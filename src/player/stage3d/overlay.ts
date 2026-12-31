// The overlays that turn a moving object into a lesson: the arrow that shows
// where something is going, the trail that shows where it has been.
//
// Both are derived from the actor they watch rather than keyed beside it. An
// arrow hand-keyed next to a move is wrong the first time the move is edited;
// an arrow worked out from the move cannot be. And both read the timeline at
// times they work out from the current one, holding nothing between frames —
// which is what lets a trail exist in a renderer that may draw frame 300
// before frame 12.
import * as THREE from 'three'
import type { StageState, Vec3 } from './timeline'

export interface VectorSpec {
  from: string
  quantity: 'velocity' | 'travel'
  scale: number
  max: number
  color: string
  width: number
  lift: number
}
export interface TrailSpec {
  from: string
  seconds: number
  points: number
  color: string
  width: number
  fade: boolean
}

/**
 * Half the gap used to read a speed off the timeline.
 *
 * A centred difference over a frame at 60: small enough to follow a change of
 * direction, wide enough that it is not reading rounding noise. Centred and
 * not backwards, because a backwards difference lags by half a frame and the
 * arrow visibly trails the thing it belongs to.
 */
export const STEP = 1 / 120

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

/**
 * How fast an actor is going at this moment, and in which direction.
 *
 * Read from the timeline either side of the moment rather than remembered
 * from the last frame — the same answer however the frames are ordered.
 */
export function velocityAt(
  id: string,
  seconds: number,
  stageAt: (t: number) => StageState,
): Vec3 | undefined {
  // Never before the start of the block: a sample at a negative time is the
  // scene's opening pose, which would read as a jolt in the first frames.
  const back = Math.max(0, seconds - STEP)
  const forward = Math.max(back + STEP, seconds + STEP)
  const a = stageAt(back).actors.get(id)
  const b = stageAt(forward).actors.get(id)
  if (!a || !b) return undefined
  const gap = forward - back
  const d = sub(b.position, a.position)
  return [d[0] / gap, d[1] / gap, d[2] / gap]
}

/** Where an actor was, newest first, over the seconds behind this moment. */
export function pathBehind(
  id: string,
  seconds: number,
  spec: Pick<TrailSpec, 'seconds' | 'points'>,
  stageAt: (t: number) => StageState,
): Vec3[] {
  const out: Vec3[] = []
  const gap = spec.seconds / (spec.points - 1)
  for (let i = 0; i < spec.points; i++) {
    const t = seconds - i * gap
    const where = stageAt(Math.max(0, t)).actors.get(id)
    if (!where) return []
    out.push([...where.position])
  }
  return out
}

/** An arrow of unit length along +y, so only its scale and its turn change. */
function arrow(color: string, width: number): THREE.Object3D {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  })
  const group = new THREE.Group()
  const head = Math.min(0.4, width * 4)
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(width / 2, width / 2, 1 - head, 10),
    material,
  )
  shaft.position.y = (1 - head) / 2
  const point = new THREE.Mesh(new THREE.ConeGeometry(width * 1.6, head, 12), material)
  point.position.y = 1 - head / 2
  group.add(shaft, point)
  return group
}

export function buildVector(a: VectorSpec): {
  root: THREE.Object3D
  watch(seconds: number, stageAt: (t: number) => StageState): void
} {
  const root = new THREE.Group()
  const shown = arrow(a.color, a.width)
  root.add(shown)
  const up = new THREE.Vector3(0, 1, 0)
  const along = new THREE.Vector3()

  return {
    root,
    watch(seconds, stageAt) {
      const state = stageAt(seconds)
      const actor = state.actors.get(a.from)
      if (!actor) {
        shown.visible = false
        return
      }
      const value =
        a.quantity === 'velocity'
          ? velocityAt(a.from, seconds, stageAt)
          : ([actor.travelled, 0, 0] as Vec3)
      const length = value ? Math.hypot(...value) * a.scale : 0
      // An arrow of no length is a cone sitting on the floor, which reads as a
      // mark on the set rather than as nothing.
      shown.visible = actor.visible && length > 1e-3
      if (!shown.visible || !value) return
      root.position.set(actor.position[0], actor.position[1] + a.lift, actor.position[2])
      along.set(value[0], value[1], value[2]).normalize()
      shown.quaternion.setFromUnitVectors(up, along)
      shown.scale.setScalar(Math.min(a.max, length))
    },
  }
}

export function buildTrail(a: TrailSpec): {
  root: THREE.Object3D
  watch(seconds: number, stageAt: (t: number) => StageState): void
} {
  const root = new THREE.Group()
  // Beads rather than a line, because a WebGL line is one pixel wide whatever
  // `linewidth` says — a trail drawn as a line is a hairline at 1080p and
  // invisible on a phone. One instanced mesh of fixed size, whose matrices are
  // rewritten each frame: nothing is allocated per frame and nothing is kept
  // between them.
  const beads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({
      color: a.color,
      emissive: a.color,
      emissiveIntensity: 0.5,
      roughness: 0.5,
    }),
    a.points,
  )
  beads.frustumCulled = false
  beads.castShadow = false
  root.add(beads)
  const place = new THREE.Matrix4()
  const at = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()

  return {
    root,
    watch(seconds, stageAt) {
      const path = pathBehind(a.from, seconds, a, stageAt)
      beads.visible = path.length === a.points
      if (!beads.visible) return
      for (const [i, p] of path.entries()) {
        // Thinning towards the oldest end reads as a trail; a line of equal
        // dots reads as a necklace, and gives no sense of which way it went.
        const left = a.fade ? 1 - i / (a.points - 1) : 1
        const r = a.width * (a.fade ? 0.25 + left * 0.75 : 1)
        at.set(p[0], p[1], p[2])
        size.setScalar(r)
        beads.setMatrixAt(i, place.compose(at, turn, size))
      }
      beads.instanceMatrix.needsUpdate = true
    },
  }
}
