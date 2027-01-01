// One clip per scene: a recording when the scene uses one, else a generated
// line, made again only when its text, voice or rate changed.
import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { probeSeconds } from '@/core/media/media'
import { measureGain, measureSilence } from '@/core/media/silence'
import { spreadOverSpeech } from '@/core/media/speech-words'
import type { Project, Scene } from '@/core/project/project'
import type { Clip, Word } from '@/core/project/timeline'
import { withWorkdir } from '@/core/storage/workdir'
import type { Workspace } from '@/core/storage/workspace'
import type { Aligner } from './aligner'
import { shiftInto } from './aligner'
import type { VoiceProvider } from './provider'

type Made = Record<string, { stamp: string; seconds: number; words?: Word[] }>
const MADE = 'voice/.made.json'

export const ttsPath = (id: string) => `voice/${id}.tts.mp3`
export const recordingPath = (id: string) => `voice/${id}.rec.webm`
const stampOf = (p: Project, s: Scene) => `${p.voice.tts}|${p.voice.rate}|${s.spoken.trim()}`
/**
 * What an alignment describes: this recording, and this line said in it.
 *
 * The recording's bytes are what identify it, so the word times cannot outlive
 * the audio they were measured from: any new take is a different digest, even
 * one the same length as the take it replaced, and a project that moves or is
 * cloned keeps its times because the bytes came with it. Reading a line of
 * speech to hash it costs nothing next to running an aligner over it.
 */
const recStampOf = (digest: string, spoken: string) => `rec|${digest}|${spoken.trim()}`
const digestOf = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 16)

async function readMade(ws: Workspace, slug: string): Promise<Made> {
  const bytes = await ws.getFile(slug, MADE)
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : {}
}

/** A recording as the timeline should see it: its speech, without the dead air at each end. */
async function recordedClip(
  ws: Workspace,
  slug: string,
  path: string,
  spoken = '',
  aligned?: Word[],
): Promise<Clip> {
  return withWorkdir(ws, slug, [path], async (dir) => {
    const file = join(dir, path)
    const seconds = await probeSeconds(file)
    const { trim, runs } = await measureSilence(file, seconds)
    const whole = trim.start === 0 && trim.end === seconds
    // A microphone reports no word times at all. An aligner's, if one has been
    // run over this take, and otherwise
    // the speech's own shape. Both beat spreading the line evenly across the
    // clip, which says a word into every pause.
    const said = spoken.trim().split(/\s+/).filter(Boolean)
    const words =
      aligned ?? (said.length ? spreadOverSpeech(said, runs, trim.start, trim.end) : undefined)
    // A recording's level is the microphone's and the room's; the synthetic
    // voice's is always the same. Measured here, the two arrive at one level
    // and the music ducks by the same amount under either.
    const gain = await measureGain(file, seconds)
    return {
      result: {
        path,
        seconds: whole ? seconds : Number((trim.end - trim.start).toFixed(3)),
        ...(whole ? {} : { trim }),
        ...(gain === undefined ? {} : { gain }),
        ...(words ? { words } : {}),
      },
      outputs: [],
    }
  })
}

/** The clips that exist now, without making any. */
export async function clipLengths(
  ws: Workspace,
  slug: string,
  project: Project,
): Promise<Record<string, Clip | undefined>> {
  const made = await readMade(ws, slug)
  const out: Record<string, Clip | undefined> = {}
  for (const scene of project.scenes) {
    const rec = scene.voice === 'recording' ? await ws.getFile(slug, recordingPath(scene.id)) : null
    if (rec) {
      // A take's length was its whole probed duration, so the moment between
      // pressing record and speaking pushed this scene and every scene after it.
      const entry = made[scene.id]
      // recordedClip reads this file and runs ffprobe and ffmpeg over it below,
      // so hashing it here is not what costs.
      const fresh =
        entry?.stamp === recStampOf(digestOf(rec), scene.spoken) ? entry.words : undefined
      out[scene.id] = await recordedClip(ws, slug, recordingPath(scene.id), scene.spoken, fresh)
    } else if (
      scene.spoken.trim() &&
      made[scene.id]?.stamp === stampOf(project, scene) &&
      (await ws.stat(slug, ttsPath(scene.id)))
    ) {
      const { seconds, words } = made[scene.id]
      out[scene.id] = words
        ? { path: ttsPath(scene.id), seconds, words }
        : { path: ttsPath(scene.id), seconds }
    }
  }
  return withSceneGain(project, out)
}

/**
 * What each scene asks for, on top of what its clip measured, so a deliberate
 * change survives the levelling instead of fighting it.
 *
 * Applied once per clip, to each path's own clips: `clipLengths` levels what it
 * read from disk, and `voiceProject` levels only what it just generated. Over
 * the merged set it would be applied twice to everything that already existed.
 */
function withSceneGain(
  project: Project,
  clips: Record<string, Clip | undefined>,
): Record<string, Clip | undefined> {
  for (const scene of project.scenes) {
    const clip = clips[scene.id]
    if (!clip || !scene.gain) continue
    const gain = Math.round(((clip.gain ?? 0) + scene.gain) * 10) / 10
    clips[scene.id] = gain ? { ...clip, gain } : { ...clip, gain: undefined }
  }
  return clips
}

/**
 * Run the aligner over every recording that has not been aligned already.
 *
 * Here and not in `clipLengths`, which is read by the editor, the preview and
 * the check on every request: alignment takes seconds per clip and a model is
 * loaded to do it. So it happens once, beside making the spoken clips, and is
 * kept in the same file under the same kind of stamp. Everything that reads
 * afterwards just finds the words already there.
 */
async function alignRecordings(
  ws: Workspace,
  slug: string,
  project: Project,
  made: Made,
  clips: Record<string, Clip | undefined>,
  aligner: Aligner,
): Promise<Record<string, Clip | undefined>> {
  const out = { ...clips }
  let wrote = false
  for (const scene of project.scenes) {
    if (scene.voice !== 'recording' || !scene.spoken.trim()) continue
    const path = recordingPath(scene.id)
    const rec = await ws.getFile(slug, path)
    const clip = out[scene.id]
    if (!rec || !clip) continue
    const stamp = recStampOf(digestOf(rec), scene.spoken)
    if (made[scene.id]?.stamp === stamp && made[scene.id]?.words) continue
    const words = await withWorkdir(ws, slug, [path], async (dir) => ({
      result: await aligner.align(join(dir, path), scene.spoken),
      outputs: [],
    }))
    // Nothing recognised, or too little of it to trust. The clip keeps the
    // times it already has, from where its speech is.
    if (!words?.length) continue
    // The aligner timed the file; the timeline counts from where the speech
    // starts, which is what the trim took off the front.
    const placed = shiftInto(words, clip.trim?.start ?? 0, clip.seconds)
    made[scene.id] = { stamp, seconds: clip.seconds, words: placed }
    out[scene.id] = { ...clip, words: placed }
    wrote = true
  }
  if (wrote) await ws.putFile(slug, MADE, JSON.stringify(made, null, 2))
  return out
}

export async function voiceProject(
  ws: Workspace,
  slug: string,
  /** Left out where none can run here: recordings are still aligned. */
  provider: VoiceProvider | undefined,
  opts: {
    only?: string
    onProgress?: (done: number, total: number) => void
    /** Word times for recordings, when one can run here. */
    aligner?: Aligner
  } = {},
): Promise<Record<string, Clip | undefined>> {
  const { project } = await ws.read(slug)
  const made = await readMade(ws, slug)
  let clips = await clipLengths(ws, slug, project)
  if (opts.aligner) clips = await alignRecordings(ws, slug, project, made, clips, opts.aligner)
  // Only what this call makes: clipLengths has already levelled what it found,
  // and a second pass over those would add the scene's gain to itself.
  const fresh: Record<string, Clip | undefined> = {}
  const todo = provider
    ? project.scenes.filter(
        (s) => (!opts.only || s.id === opts.only) && s.spoken.trim() && !clips[s.id],
      )
    : []
  let done = 0
  for (const scene of todo) {
    opts.onProgress?.(done++, todo.length)
    // `todo` is empty without a provider, so this never fires; it is how the
    // type checker learns that.
    if (!provider) break
    if (scene.voice === 'recording' && (await ws.stat(slug, recordingPath(scene.id)))) continue
    const text = scene.spoken.trim()
    const path = ttsPath(scene.id)
    const { seconds, words } = await withWorkdir(ws, slug, [], async (dir) => {
      await mkdir(dirname(join(dir, path)), { recursive: true })
      const said = await provider.speak(
        text,
        { voice: project.voice.tts, rate: project.voice.rate },
        join(dir, path),
      )
      return {
        result: { seconds: await probeSeconds(join(dir, path)), words: said?.words },
        outputs: [path],
      }
    })
    // Kept with the stamp, so word times never outlive the audio they describe.
    made[scene.id] = words
      ? { stamp: stampOf(project, scene), seconds, words }
      : { stamp: stampOf(project, scene), seconds }
    await ws.putFile(slug, MADE, JSON.stringify(made, null, 2))
    fresh[scene.id] = words ? { path, seconds, words } : { path, seconds }
  }
  opts.onProgress?.(todo.length, todo.length)
  return { ...clips, ...withSceneGain(project, fresh) }
}
