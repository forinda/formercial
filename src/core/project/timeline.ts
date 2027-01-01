// When each scene starts and how long it lasts. Every render driver gets this
// resolved timeline, so they all cut the same way.
import { shownIn, type Format, type Project, type Scene } from './project'

/** A spoken word and when it's said, in seconds from the start of its clip. */
export type Word = { text: string; start: number; end: number }
export type Clip = {
  path: string
  seconds: number
  words?: Word[]
  /**
   * The part of a recording worth playing, when its ends are dead air.
   *
   * `seconds` is already the trimmed length, so the timeline needs nothing
   * special; the audio graph cuts the file to match. The file itself is never
   * rewritten, so this can be measured again or ignored.
   */
  trim?: { start: number; end: number }
  /**
   * How far this clip's level is moved before anything mixes it, in dB: what
   * its own measurement asks for, plus whatever its scene asks for on top.
   */
  gain?: number
}
/** A sound laid over a scene, at a time measured from the scene's own start. */
export type TimelineSound = { file: string; at: number; volume: number; pan: number }

export type TimelineScene = {
  id: string
  start: number
  length: number
  clip?: Clip
  sounds?: TimelineSound[]
}
export type Timeline = { scenes: TimelineScene[]; total: number }

// Tenths of a second, as integers, so starts don't drift over many scenes.
const tenths = (seconds: number) => Math.ceil(Math.round(seconds * 1000) / 100)

export function resolveTimeline(
  project: Project,
  clips: Record<string, Clip | undefined>,
  /** How long a scene's blocks take to appear, plus `read` seconds to read them. */
  needs: (s: Scene, read?: number, format?: Format) => number,
  /**
   * The format being rendered, when there is one.
   *
   * A scene the project keeps for another shape takes no time here and is
   * given no voice, so the video closes up around it rather than holding
   * several seconds of nothing. Left out — the editor's own board, a length
   * asked for in the abstract — every scene counts.
   */
  format?: Format,
): Timeline {
  // The lead pushes every scene, and with them every clip's adelay, so the
  // sound moves with the picture instead of starting under the opening fade.
  let at = tenths(project.leadSeconds)
  const scenes = project.scenes
    .filter((s) => shownIn(s, format))
    .map((scene) => {
      const clip = clips[scene.id]
      const pause = project.pauseSeconds
      // A voiced scene has been explained already: a short pause shortens its reading time too.
      const length = tenths(
        Math.max(
          scene.minSeconds,
          needs(scene, clip ? Math.min(1, pause) : 1, format),
          clip ? clip.seconds + pause : 0,
        ),
      )
      const entry: TimelineScene = { id: scene.id, start: at / 10, length: length / 10 }
      if (clip) entry.clip = clip
      // Kept scene-relative here as well: the graph adds the scene's start, so a
      // scene that grows or moves takes its sounds with it.
      if (scene.sounds.length) entry.sounds = scene.sounds
      at += length
      return entry
    })
  return { scenes, total: (at + tenths(project.tailSeconds)) / 10 }
}
