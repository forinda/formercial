// What a 3D scene looks like at any moment, worked out from time alone. Nothing
// here depends on what was drawn before, so frames can be drawn in any order.
import { clamp, EASES } from '../ease'
import { Stage3dCameraSchema, type Block, type Project } from '@/core/project/project'

export type Stage3d = Extract<Block, { type: 'stage3d' }>
type Vec3 = [number, number, number]
type Action = Stage3d['timeline'][number]

export interface ClipState {
  name: string
  time: number
  /** The clip being blended out of, and how far along: 1 is fully the new clip. */
  from?: { name: string; time: number }
  blend: number
}
export interface ActorState {
  position: Vec3
  /** Radians. */
  rotate: number
  /** Radians around the side-to-side axis: nose up and down. */
  tilt: number
  /** Radians around the forward axis: a lean. */
  roll: number
  /** Per axis, so an actor can be stretched as well as sized. */
  scale: Vec3
  visible: boolean
  open: number
  /** How far it has moved in total, which turns a car's wheels. */
  travelled: number
  clip?: ClipState
}
export interface CameraState {
  position: Vec3
  target: Vec3
  size: number
  fov: number
}
export interface StageState {
  actors: Map<string, ActorState>
  camera: CameraState
}

const CLIP_BLEND = 0.25
const TURN_SECONDS = 0.3
/** World units a person of scale 1 covers per second at normal walk speed. */
export const WALK_STRIDE = 1.72
const TAU = Math.PI * 2

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** One number means all three axes; the schema takes either. */
const sized = (s: number | Vec3): Vec3 => (typeof s === 'number' ? [s, s, s] : [...s])
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
]
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** The short way round from one angle to another. */
const turn = (a: number, b: number, k: number) => {
  const d = ((((b - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI
  return a + d * k
}
const ordered = (timeline: Action[]) =>
  timeline
    .map((a, i) => ({ a, i }))
    .sort((x, y) => x.a.at - y.a.at || x.i - y.i)
    .map((x) => x.a)

/** Seconds until the last thing in the timeline has finished. */
export function stage3dLength(b: Pick<Stage3d, 'timeline'>): number {
  return Math.max(0, ...b.timeline.map((a) => a.at + a.seconds))
}

/** A wrong name in a timeline does nothing silently otherwise, so say which one. */
export function stageProblems(b: Pick<Stage3d, 'actors' | 'timeline'>): string[] {
  const ids = new Set<string>()
  const problems: string[] = []
  for (const actor of b.actors) {
    if (ids.has(actor.id)) problems.push(`two actors are called "${actor.id}"`)
    ids.add(actor.id)
  }
  for (const actor of b.actors) {
    if (actor.parent === undefined) continue
    if (actor.parent === actor.id) problems.push(`"${actor.id}" is its own parent`)
    else if (!ids.has(actor.parent))
      problems.push(`"${actor.id}" sits on "${actor.parent}", which is not an actor`)
  }
  const loop = parentLoop(b.actors)
  if (loop) problems.push(`these actors sit on each other: ${loop.join(' on ')}`)
  for (const a of b.timeline) {
    if (a.actor !== 'camera' && !ids.has(a.actor)) problems.push(`no actor called "${a.actor}"`)
  }
  return problems
}

/**
 * The first cycle in the parent chains, as the ids that form it.
 *
 * A cycle is not a drawing problem to be noticed later: attaching a to b and b
 * to a detaches both from the scene, and the actors simply never appear. Said
 * here, with the names, before anything is built.
 */
function parentLoop(actors: Stage3d['actors']): string[] | undefined {
  const parents = new Map(actors.map((a) => [a.id, a.parent]))
  for (const actor of actors) {
    const seen: string[] = []
    for (let id: string | undefined = actor.id; id !== undefined; id = parents.get(id)) {
      if (seen.includes(id)) return [...seen.slice(seen.indexOf(id)), id]
      seen.push(id)
    }
  }
  return undefined
}

/** A clip that can't play would otherwise do nothing, with no sign of why. */
export function clipProblem(
  timeline: Stage3d['timeline'],
  actor: string,
  clips: string[],
): string | undefined {
  const missing = timeline.find((a) => a.actor === actor && a.clip && !clips.includes(a.clip))
  if (!missing) return undefined
  return clips.length
    ? `"${actor}" has no clip "${missing.clip}"; it has ${clips.join(', ')}`
    : `"${actor}" has no clip "${missing.clip}"; it has no animations`
}

/**
 * The camera a 3D block starts from.
 *
 * `"continue"` is resolved before anything draws, by withContinuedCameras, so by
 * here it is always a pose. If one ever reaches this far it falls back to the
 * default rather than failing: a scene drawn from the wrong angle is a better
 * answer than a render that stops.
 */
const DEFAULT_CAMERA = Stage3dCameraSchema.parse({})

export const cameraOf = (b: Pick<Stage3d, 'camera'>) =>
  b.camera === 'continue' ? DEFAULT_CAMERA : b.camera

export function stageAt(b: Pick<Stage3d, 'actors' | 'timeline' | 'camera'>, t: number): StageState {
  const actions = ordered(b.timeline)
  const actors = new Map<string, ActorState>()
  for (const actor of b.actors) {
    const person = actor.kind === 'person'
    const mine = actions.filter((a) => a.actor === actor.id)
    const s: ActorState = {
      position: [...actor.position],
      rotate: (actor.rotate * Math.PI) / 180,
      tilt: (actor.tilt * Math.PI) / 180,
      roll: (actor.roll * Math.PI) / 180,
      scale: sized(actor.scale),
      visible: !actor.hidden,
      open: 0,
      travelled: 0,
    }
    let idle = person ? 'stand' : undefined
    let clip: { name: string; start: number; speed: number; until: number } | undefined = idle
      ? { name: idle, start: 0, speed: 1, until: Infinity }
      : undefined
    let last: { name: string; time: number } | undefined
    let since = -Infinity
    const change = (next: typeof clip, when: number) => {
      last = clip ? { name: clip.name, time: (when - clip.start) * clip.speed } : undefined
      clip = next
      since = when
    }
    for (const a of mine) {
      if (t < a.at) break
      // A clip that has run its time goes back to standing before the next one starts.
      if (clip && clip.until <= a.at) {
        change(
          idle ? { name: idle, start: clip.until, speed: 1, until: Infinity } : undefined,
          clip.until,
        )
      }
      const k = a.seconds > 0 ? EASES[a.ease](clamp((t - a.at) / a.seconds)) : 1
      if (a.move) {
        const from = s.position
        const moved = distance(from, a.move)
        const faces = a.face ?? person
        if (faces && Math.hypot(a.move[0] - from[0], a.move[2] - from[2]) > 1e-6) {
          const heading = Math.atan2(a.move[0] - from[0], a.move[2] - from[2])
          s.rotate = turn(s.rotate, heading, clamp((t - a.at) / TURN_SECONDS))
        }
        s.travelled += moved * k
        s.position = lerp3(from, a.move, k)
      }
      if (a.rotate !== undefined) s.rotate = turn(s.rotate, (a.rotate * Math.PI) / 180, k)
      if (a.tilt !== undefined) s.tilt = lerp(s.tilt, (a.tilt * Math.PI) / 180, k)
      if (a.roll !== undefined) s.roll = lerp(s.roll, (a.roll * Math.PI) / 180, k)
      if (a.look) {
        // Turn and tilt together, from where the actor is to where it should be
        // looking. The stage applies these as a YXZ Euler, whose forward is
        // (sin y cos x, -sin x, cos y cos x): with these two angles that is
        // exactly the direction below, so the actor points at the point and not
        // near it.
        const [dx, dy, dz] = [
          a.look[0] - s.position[0],
          a.look[1] - s.position[1],
          a.look[2] - s.position[2],
        ]
        const flat = Math.hypot(dx, dz)
        if (flat > 1e-6 || Math.abs(dy) > 1e-6) {
          if (flat > 1e-6) s.rotate = turn(s.rotate, Math.atan2(dx, dz), k)
          s.tilt = lerp(s.tilt, -Math.atan2(dy, flat), k)
        }
      }
      if (a.scale !== undefined) {
        const to = sized(a.scale)
        s.scale = [
          lerp(s.scale[0], to[0], k),
          lerp(s.scale[1], to[1], k),
          lerp(s.scale[2], to[2], k),
        ]
      }
      if (a.open !== undefined) s.open = lerp(s.open, a.open, k)
      if (a.show !== undefined) s.visible = a.show
      const walks = person && a.move && !a.clip && a.seconds > 0
      if (a.clip || walks) {
        const name = a.clip ?? 'walk'
        const speed =
          a.speed ?? (name === 'walk' && a.move && a.seconds > 0 ? walkSpeed(mine, a, actor) : 1)
        change(
          { name, start: a.at, speed, until: a.seconds > 0 ? a.at + a.seconds : Infinity },
          a.at,
        )
        if (a.seconds === 0 && person) idle = name
      }
    }
    if (clip && clip.until <= t) {
      change(
        idle ? { name: idle, start: clip.until, speed: 1, until: Infinity } : undefined,
        clip.until,
      )
    }
    if (clip) {
      s.clip = {
        name: clip.name,
        time: (t - clip.start) * clip.speed,
        ...(last ? { from: { name: last.name, time: last.time + (t - since) } } : {}),
        blend: clamp((t - since) / CLIP_BLEND),
      }
    }
    actors.set(actor.id, s)
  }
  const start = cameraOf(b)
  const camera: CameraState = {
    position: [...start.position],
    target: [...start.target],
    size: start.size,
    fov: start.fov,
  }
  for (const a of actions) {
    if (a.actor !== 'camera' || t < a.at) continue
    const k = a.seconds > 0 ? EASES[a.ease](clamp((t - a.at) / a.seconds)) : 1
    if (a.move) camera.position = lerp3(camera.position, a.move, k)
    if (a.target) camera.target = lerp3(camera.target, a.target, k)
    if (a.size !== undefined) camera.size = lerp(camera.size, a.size, k)
    if (a.fov !== undefined) camera.fov = lerp(camera.fov, a.fov, k)
  }
  return { actors, camera }
}

/**
 * What the depth-of-field pass is set to at a moment.
 *
 * Focus is the camera's own distance to what it is looking at, so the subject
 * stays sharp through a move with no second set of numbers to keep in step —
 * and, like everything else here, it is worked out from the time alone.
 *
 * The two coefficients are BokehPass's units, which are nothing like world
 * units: its own defaults (aperture 0.025, maxblur 1) smear the entire frame.
 * At `depth: 1` these give a visible but still readable fall-off.
 */
export function bokehAt(
  post: { depth: number },
  camera: Pick<CameraState, 'position' | 'target'>,
): { focus: number; aperture: number; maxblur: number } {
  return {
    focus: Math.max(0.1, distance(camera.position, camera.target)),
    aperture: post.depth * 0.0004,
    maxblur: post.depth * 0.01,
  }
}

/** How fast a walk plays so the feet keep pace with the ground. */
function walkSpeed(mine: Action[], a: Action, actor: Stage3d['actors'][number]): number {
  let from: Vec3 = [...actor.position]
  // Height, not all three: a stride is as long as the legs taking it, and a
  // person stretched sideways still covers the ground at their own height.
  let scale = sized(actor.scale)[1]
  for (const earlier of mine) {
    if (earlier === a) break
    if (earlier.move) from = earlier.move
    if (earlier.scale !== undefined) scale = sized(earlier.scale)[1]
  }
  return distance(from, a.move!) / a.seconds / (WALK_STRIDE * scale)
}

/**
 * Resolve every `camera: "continue"` to where the previous 3D scene's camera
 * finished, so a match cut is the same numbers rather than two poses copied by
 * hand that drift apart by 0.01.
 *
 * A pure function of the project, run once before anything draws: the rest of
 * the engine then only ever sees a pose, and a frame still depends on nothing
 * but its own time.
 *
 * `view` and `tallZoom` continue too. A cut from an isometric camera to a
 * perspective one is not a match however well the position lines up.
 */
export function withContinuedCameras(project: Project): Project {
  let last: Stage3d['camera'] | undefined
  let seen = false
  const scenes = project.scenes.map((scene) => {
    if (scene.kind !== 'blocks') return scene
    const blocks = scene.blocks.map((block) => {
      if (block.type !== 'stage3d') return block
      const b = block as Stage3d
      const carried = b.camera === 'continue' && last ? last : b.camera
      const resolved: Stage3d = { ...b, camera: carried }
      const end = stageAt(resolved, stage3dLength(resolved)).camera
      last = { ...cameraOf(resolved), ...end, position: [...end.position], target: [...end.target] }
      seen = true
      return resolved
    })
    return { ...scene, blocks }
  })
  return seen ? { ...project, scenes } : project
}
