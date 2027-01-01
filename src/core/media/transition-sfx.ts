import type { Project } from '@/core/project/project'
import type { Timeline, TimelineSound } from '@/core/project/timeline'
import { SFX_DIR, SFX_VOLUME, type SfxName, hasSfx, sfxPath } from './sfx'

/**
 * Put the default sound on every cut.
 *
 * #141's point is that this costs a project nothing: the transition kind is
 * already in the data, so a lesson written a year ago gets its whooshes by
 * being rendered again, with no edit to any scene.
 *
 * The sound goes at the incoming scene's own start, which is where the cut is.
 * `at` is scene-relative, so a scene that later grows or moves carries its
 * sound with it, exactly as an authored one does.
 */
export function withTransitionSfx(
  project: Pick<Project, 'sfx' | 'scenes'>,
  timeline: Timeline,
): Timeline {
  if (project.sfx === false) return timeline
  const byId = new Map(project.scenes.map((s) => [s.id, s]))
  return {
    ...timeline,
    scenes: timeline.scenes.map((at, i) => {
      // The first scene is not transitioned into: there is nothing behind it,
      // so a whoosh there marks a seam that the viewer never saw.
      if (i === 0) return at
      const kind = byId.get(at.id)?.transition
      if (!kind || !hasSfx(kind)) return at
      const sound: TimelineSound = {
        file: sfxPath(kind),
        at: 0,
        volume: SFX_VOLUME[kind],
        pan: 0,
      }
      // The project's own sounds come first and keep their place. This is an
      // addition to what a scene asked for, never a replacement for it.
      return { ...at, sounds: [...(at.sounds ?? []), sound] }
    }),
  }
}

/**
 * Which default sounds a timeline actually needs, each named once.
 *
 * Names, not paths: the caller needs both the path to stage at and the bytes to
 * put there, and taking a name apart to get back to the sound it came from is
 * the kind of string surgery that goes wrong quietly.
 */
export function sfxFilesFor(timeline: Timeline): SfxName[] {
  const want = new Set<SfxName>()
  for (const scene of timeline.scenes)
    for (const sound of scene.sounds ?? []) {
      const name = sound.file.startsWith(SFX_DIR)
        ? sound.file.slice(SFX_DIR.length).replace(/\.wav$/, '')
        : ''
      if (hasSfx(name)) want.add(name)
    }
  return [...want]
}
