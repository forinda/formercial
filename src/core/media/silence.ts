// What to leave out of a recording: the dead air before someone speaks and
// after they stop. The file itself is never rewritten, so a trim can be
// measured again, widened, or ignored.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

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
  // silencedetect reports on stderr, and the shared run() helper resolves with
  // stdout — which for this command is empty, so it has to be read directly.
  // -nostats keeps the progress spam out of what we parse.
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
      '-af',
      `silencedetect=noise=${FLOOR}:d=${HOLD}`,
      '-f',
      'null',
      '-',
    ],
    { maxBuffer: 4 << 20 },
  ).catch(() => ({ stderr: '' }))
  return readSilence(String(stderr), seconds)
}
