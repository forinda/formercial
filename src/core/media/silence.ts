// What to leave out of a recording and how loud it is: the dead air before
// someone speaks and after they stop, and how far its level sits from the one
// everything else arrives at. The file itself is never rewritten, so both can
// be measured again, adjusted by hand, or ignored.
import { type Run, readSpeechRuns } from './speech-words'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

/**
 * The longest a measurement is allowed to run, and the longest take it is run
 * on at all.
 *
 * Both of these decode a file that arrived over the network, on a request
 * anybody with the project open can make. A damaged or deliberately awkward
 * container can keep ffmpeg busy for far longer than its own length suggests,
 * so the clock is the real bound and the length is a cheap one taken first.
 * Past either, the clip is used whole: the worst case is dead air left in, not
 * a request that never ends.
 */
const MEASURE_MS = 20_000
const LONGEST = 30 * 60

/** ffmpeg's own report of a file, with nothing decoded but its audio. */
async function report(file: string, filter: string): Promise<string> {
  const { stderr } = await exec(
    'ffmpeg',
    [
      // Local files only: a crafted upload can't make ffmpeg fetch anything.
      '-protocol_whitelist',
      'file,pipe',
      '-v',
      'info',
      '-nostats',
      '-i',
      file,
      // Audio only. A recording carrying video, subtitle or data streams has
      // no reason to have them decoded here, and a picture track is the
      // expensive part of a WebM.
      '-vn',
      '-sn',
      '-dn',
      '-map',
      '0:a:0',
      '-af',
      filter,
      '-f',
      'null',
      '-',
    ],
    // SIGTERM is what ffmpeg catches to finish writing; nothing here wants the
    // output, so a measurement past its time is killed outright.
    { maxBuffer: 4 << 20, timeout: MEASURE_MS, killSignal: 'SIGKILL' },
  ).catch(() => ({ stderr: '' }))
  return String(stderr)
}

/** Seconds of a clip worth playing, as an offset and an end. */
export type Trim = { start: number; end: number }

/**
 * Anything this quiet for this long is not speech.
 *
 * -45 dB is below room tone on a usual desk microphone and well under any
 * voice; 0.25 s is longer than the gap inside a word and shorter than the
 * pause before someone starts.
 */
const FLOOR = '-45dB'
const HOLD = 0.25

/**
 * Where the speech in a recording starts and ends.
 *
 * Only the silence at each end is trimmed. A pause in the middle is how someone
 * talks, and closing it would change what they said; `silenceremove` would have
 * taken those out too.
 */
export function readSilence(log: string, seconds: number): Trim {
  const starts = [...log.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]))
  const ends = [...log.matchAll(/silence_end:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]))

  // Leading: a silence that begins at the very top of the file ends where the
  // speech begins. One that begins later is a pause, and stays.
  const leading = starts.length && starts[0]! <= 0.05 ? (ends[0] ?? 0) : 0
  // Trailing: the last silence, if it runs out to the end of the file. ffmpeg
  // reports an end for it at EOF as readily as it leaves one open, so both have
  // to count — reading only the open case left every trailing silence in place.
  const lastStart = starts[starts.length - 1]
  const lastEnd = ends[ends.length - 1]
  const openToEnd = starts.length > ends.length
  const closedAtEnd = lastEnd !== undefined && lastEnd >= seconds - 0.05
  const trailing =
    lastStart !== undefined && lastStart > 0 && (openToEnd || closedAtEnd) ? lastStart : seconds

  const start = Math.max(0, Math.min(leading, seconds))
  const end = Math.max(start, Math.min(trailing, seconds))
  // A take that is silent throughout measures as nothing to play, which would
  // collapse its scene to zero: leave it whole and let someone listen to it.
  return end - start < 0.05 ? { start: 0, end: seconds } : { start, end }
}

/** Measure a recording's dead air with ffmpeg, without touching the file. */
export async function measureTrim(file: string, seconds: number): Promise<Trim> {
  return (await measureSilence(file, seconds)).trim
}

/**
 * One silencedetect pass, read twice.
 *
 * The trim wants the silence at each end; placing a recording's words wants
 * every silence in the middle as well (#144). Both come out of the same log,
 * so asking for the second costs no further pass over the audio.
 */
export async function measureSilence(
  file: string,
  seconds: number,
): Promise<{ trim: Trim; runs: Run[] }> {
  if (!(seconds > 0) || seconds > LONGEST)
    return {
      trim: { start: 0, end: seconds },
      runs: seconds > 0 ? [{ start: 0, end: seconds }] : [],
    }
  // silencedetect reports on stderr, and the shared run() helper resolves with
  // stdout — which for this command is empty, so it has to be read directly.
  const log = await report(file, `silencedetect=noise=${FLOOR}:d=${HOLD}`)
  return { trim: readSilence(log, seconds), runs: readSpeechRuns(log, seconds) }
}

/**
 * The level every clip is brought to before anything mixes it, in LUFS.
 *
 * A real en-US-AvaNeural clip measures -20.8, so this is where the synthetic
 * voice already sits: a project of nothing but TTS is unchanged by any of this,
 * and a recording is brought to meet it rather than the other way round.
 */
export const CLIP_LUFS = -20.8

/**
 * The most a clip's level is moved, in dB.
 *
 * A take 20 dB down is a microphone problem, and lifting it that far lifts the
 * room with it. Past this the honest answer is to record it again, so the gain
 * stops here and the result still sounds wrong on purpose.
 */
const MOST = 12

/** How far a clip is from CLIP_LUFS, in dB, from ffmpeg's own measurement. */
export function readLoudness(log: string): number | undefined {
  // ebur128 prints a summary block at the end; the framelog is turned off, so
  // "I:" appears once.
  const found = /^\s*I:\s*(-?[\d.]+)\s*LUFS/m.exec(log)
  const lufs = found ? Number(found[1]) : NaN
  // A silent clip measures -inf, which is not a level to correct.
  return Number.isFinite(lufs) && lufs > -70 ? lufs : undefined
}

/**
 * The gain that brings a clip to CLIP_LUFS, rounded to a tenth of a dB and held
 * inside MOST. Undefined when there is nothing to measure or nothing to do.
 */
export async function measureGain(file: string, seconds: number): Promise<number | undefined> {
  if (!(seconds > 0) || seconds > LONGEST) return undefined
  const lufs = readLoudness(await report(file, 'ebur128=framelog=quiet'))
  if (lufs === undefined) return undefined
  const gain = Math.round(Math.max(-MOST, Math.min(MOST, CLIP_LUFS - lufs)) * 10) / 10
  // Under a tenth of a dB is not a difference anybody hears.
  return Math.abs(gain) < 0.1 ? undefined : gain
}
