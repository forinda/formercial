// Where a sound sits in the stereo picture, worked out from where the thing
// making it is on screen.
//
// A card sliding in from the right should sound like it came from the right,
// and in a 3D scene nobody should have to keep a `pan` number in step with a
// move by hand. The stage already knows where every actor is at every moment;
// this reads the one the sound belongs to and turns it into a position.
//
// Not HRTF, no reverb sends: both collapse on a phone speaker, which is where
// most of this is watched. A plain pan is most of the effect for almost none
// of the work.
import { FORMATS, type Block, type Format, type Scene } from '@/core/project/project'
import type { Timeline } from '@/core/project/timeline'
import { stageAt, type CameraState, type Vec3 } from './timeline'

type Stage3d = Extract<Block, { type: 'stage3d' }>
type Sound = Scene['sounds'][number]

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (v: Vec3): Vec3 => {
  const n = Math.hypot(...v)
  return n < 1e-9 ? [0, 0, 0] : [v[0] / n, v[1] / n, v[2] / n]
}

/**
 * Half the width the camera can see, at the depth the subject is on.
 *
 * An isometric camera's `size` is how many world units tall the 16:9 picture
 * is, so the width follows from the shape of the frame. A perspective camera
 * widens with distance, which is the whole point of it.
 */
export function halfWidth(camera: CameraState, view: Stage3dView, aspect: number): number {
  if (view === 'isometric') return (camera.size * aspect) / 2
  const away = Math.hypot(...sub(camera.target, camera.position))
  return Math.tan((camera.fov * Math.PI) / 360) * away * aspect
}

export type Stage3dView = 'isometric' | 'perspective'

/**
 * How far across the frame an actor is, from -1 at the left edge to 1 at the
 * right — or nothing, when there is no such actor to follow.
 *
 * Measured along the camera's own right, not along world x: a camera looking
 * down the x axis would otherwise put everything in the middle.
 */
export function panFor(
  b: Pick<Stage3d, 'actors' | 'timeline' | 'camera'>,
  actor: string,
  seconds: number,
  view: Stage3dView,
  aspect: number,
): number | undefined {
  const state = stageAt(b, seconds)
  const where = state.actors.get(actor)
  if (!where) return undefined
  const camera = state.camera
  const forward = unit(sub(camera.target, camera.position))
  const right = unit(cross(forward, [0, 1, 0]))
  // A camera looking straight down has no right of its own; nothing sensible
  // to pan along, so the sound stays in the middle.
  if (Math.hypot(...right) < 1e-9) return 0
  const across = dot(sub(where.position, camera.target), right)
  const half = halfWidth(camera, view, aspect)
  if (half < 1e-6) return 0
  return Math.max(-1, Math.min(1, across / half))
}

/** The shape of the frame, as a width over a height. */
export const aspectOf = (format: Format) => FORMATS[format][0] / FORMATS[format][1]

/**
 * The scene's sounds, with the ones that follow an actor placed where that
 * actor is at the moment they play.
 *
 * Worked out once, when the timeline is resolved, because the audio graph is
 * built before a frame is drawn and cannot change its mind halfway.
 */
export function placedSounds(
  scene: { kind: string; blocks?: Block[]; sounds: Sound[] },
  format: Format,
): Sound[] {
  const stage = scene.blocks?.find((b) => b.type === 'stage3d') as Stage3d | undefined
  if (!stage) return scene.sounds
  const view = typeof stage.camera === 'object' ? stage.camera.view : 'isometric'
  const aspect = aspectOf(format)
  return scene.sounds.map((sound) => {
    if (!sound.from) return sound
    const pan = panFor(stage, sound.from, sound.at, view, aspect)
    return pan === undefined ? sound : { ...sound, pan }
  })
}

/**
 * A timeline whose sounds know where they are.
 *
 * Applied on the way to the renderer rather than inside `resolveTimeline`,
 * which belongs to the project and has no business knowing what a 3D stage
 * is.
 */
export function withPlacedSounds(
  project: { scenes: Scene[] },
  timeline: Timeline,
  format: Format,
): Timeline {
  const byId = new Map(project.scenes.map((s) => [s.id, s]))
  return {
    ...timeline,
    scenes: timeline.scenes.map((at) => {
      const scene = byId.get(at.id)
      if (!at.sounds || !scene || scene.kind !== 'blocks') return at
      return { ...at, sounds: placedSounds(scene, format) }
    }),
  }
}
