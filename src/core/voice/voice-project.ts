// One clip per scene: a recording when the scene uses one, else a generated
// line, made again only when its text, voice or rate changed.
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { probeSeconds } from '@/core/media/media'
import { measureGain, measureSilence } from '@/core/media/silence'
import { spreadOverSpeech } from '@/core/media/speech-words'
import type { Project, Scene } from '@/core/project/project'
import type { Clip, Word } from '@/core/project/timeline'
import { withWorkdir } from '@/core/storage/workdir'
import type { Workspace } from '@/core/storage/workspace'
import type { VoiceProvider } from './provider'

type Made = Record<string, { stamp: string; seconds: number; words?: Word[] }>
const MADE = 'voice/.made.json'

export const ttsPath = (id: string) => `voice/${id}.tts.mp3`
export const recordingPath = (id: string) => `voice/${id}.rec.webm`
const stampOf = (p: Project, s: Scene) => `${p.voice.tts}|${p.voice.rate}|${s.spoken.trim()}`

async function readMade(ws: Workspace, slug: string): Promise<Made> {
  const bytes = await ws.getFile(slug, MADE)
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : {}
}

/** A recording as the timeline should see it: its speech, without the dead air at each end. */
async function recordedClip(ws: Workspace, slug: string, path: string, spoken = ''): Promise<Clip> {
  return withWorkdir(ws, slug, [path], async (dir) => {
    const file = join(dir, path)
    const seconds = await probeSeconds(file)
    const { trim, runs } = await measureSilence(file, seconds)
    const whole = trim.start === 0 && trim.end === seconds
    // A microphone reports no word times, so without this the caption spreads
    // the line evenly and lights a word that has not been said yet the moment
    // anyone pauses. This is where the speech is, not what was said in it.
    const said = spoken.trim().split(/\s+/).filter(Boolean)
    const words = said.length ? spreadOverSpeech(said, runs, trim.start, trim.end) : undefined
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
    if (scene.voice === 'recording' && (await ws.stat(slug, recordingPath(scene.id)))) {
      // A take's length was its whole probed duration, so the moment between
      // pressing record and speaking pushed this scene and every scene after it.
      out[scene.id] = await recordedClip(ws, slug, recordingPath(scene.id), scene.spoken)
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

export async function voiceProject(
  ws: Workspace,
  slug: string,
  provider: VoiceProvider,
  opts: { only?: string; onProgress?: (done: number, total: number) => void } = {},
): Promise<Record<string, Clip | undefined>> {
  const { project } = await ws.read(slug)
  const made = await readMade(ws, slug)
  const clips = await clipLengths(ws, slug, project)
  // Only what this call makes: clipLengths has already levelled what it found,
  // and a second pass over those would add the scene's gain to itself.
  const fresh: Record<string, Clip | undefined> = {}
  const todo = project.scenes.filter(
    (s) => (!opts.only || s.id === opts.only) && s.spoken.trim() && !clips[s.id],
  )
  let done = 0
  for (const scene of todo) {
    opts.onProgress?.(done++, todo.length)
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
