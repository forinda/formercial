// When each piece of music plays, in seconds, worked out from what the project
// wrote and how long the scenes turned out to be.
//
// A cue may say when it starts in seconds or by naming a scene. The scene is
// the useful one: a cue pinned to a scene stays with it when the scene before
// it grows, and a number does not.
import { musicList, type Project } from '@/core/project/project'
import type { Timeline } from '@/core/project/timeline'

/** One piece of music, placed on the finished timeline. */
export type MusicBed = {
  file: string
  volume: number
  duck: number
  from: number
  to: number
  fadeIn: number
  fadeOut: number
}

/** The shortest cue worth laying in: under this it is a click, not music. */
const LEAST = 0.2

const at = (
  where: number | string | undefined,
  scenes: Timeline['scenes'],
  end: boolean,
  fallback: number,
): number => {
  if (where === undefined) return fallback
  if (typeof where === 'number') return where
  const scene = scenes.find((s) => s.id === where)
  // A name nobody used falls back rather than throwing: a renamed scene should
  // cost the project its cue placement, not its render.
  if (!scene) return fallback
  return end ? scene.start + scene.length : scene.start
}

/**
 * The fades a cue gets when it doesn't say.
 *
 * A cue that runs from the start of the video, or to the end of it, needs
 * none of its own: the master chain already fades the whole mix in and out,
 * and a second fade under the first only makes the opening quieter. A cue
 * that starts or ends in the middle needs one, or the music arrives and
 * leaves with a bump — held to a third of the cue so a short sting is not
 * mostly fade.
 */
export const defaultFade = (span: number, atEdge: boolean, most: number): number =>
  atEdge ? 0 : Math.min(most, span / 3)

/** Every cue the project asks for, in order, with its times resolved. */
export function musicBeds(music: Project['music'], timeline: Timeline): MusicBed[] {
  const total = timeline.total
  return musicList(music)
    .map((cue) => {
      const from = Math.max(0, Math.min(total, at(cue.from, timeline.scenes, false, 0)))
      const to = Math.max(0, Math.min(total, at(cue.to, timeline.scenes, true, total)))
      const span = to - from
      return {
        file: cue.file,
        volume: cue.volume,
        duck: cue.duck,
        from,
        to,
        fadeIn: cue.fadeIn ?? defaultFade(span, from <= 0, 1),
        fadeOut: cue.fadeOut ?? defaultFade(span, to >= total, 1.5),
      }
    })
    .filter((bed) => bed.to - bed.from >= LEAST)
}
