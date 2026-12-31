// The measuring overlays: a dimension line with the distance on it, the angle
// at a corner, and the axes that say how big a unit is.
//
// Every number here is read off the timeline on the frame it is shown on. A
// distance typed into the scene is true once and wrong after the first edit of
// the move it describes; a distance measured each frame cannot be. And none of
// them keeps anything between frames, which is what lets them exist in a
// renderer that may draw frame 300 before frame 12.
import * as THREE from 'three'
import { ARC_POINTS } from '@/core/project/project'
import { liveTexture, textTexture } from './text'
import type { StageState, Vec3 } from './timeline'

export interface MeasureSpec {
  from: string
  to: string
  unit: string
  digits: number
  lift: number
  color: string
  width: number
  label: boolean
}
export interface AngleSpec {
  at: string
  from: string
  to: string
  radius: number
  color: string
  width: number
  label: boolean
}
export interface AxesSpec {
  size: number
  grid: number
  ticks: boolean
  color: string
}

type At = (t: number) => StageState

const vec = (p: Vec3) => new THREE.Vector3(p[0], p[1], p[2])

/** How far apart two actors are, or nothing if either is not in the scene. */
export function spanBetween(
  from: string,
  to: string,
  seconds: number,
  stageAt: At,
): { a: Vec3; b: Vec3; distance: number } | undefined {
  const state = stageAt(seconds)
  const one = state.actors.get(from)
  const other = state.actors.get(to)
  if (!one || !other) return undefined
  const a = one.position
  const b = other.position
  return { a, b, distance: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) }
}

/**
 * The angle at a corner, in degrees, between the directions to two actors.
 *
 * Degrees and not radians because the number is going on the screen for a
 * person to read, and nobody reads 0.785 as an eighth of a turn.
 */
export function angleBetween(
  a: Pick<AngleSpec, 'at' | 'from' | 'to'>,
  seconds: number,
  stageAt: At,
): { corner: Vec3; one: THREE.Vector3; other: THREE.Vector3; degrees: number } | undefined {
  const state = stageAt(seconds)
  const corner = state.actors.get(a.at)
  const from = state.actors.get(a.from)
  const to = state.actors.get(a.to)
  if (!corner || !from || !to) return undefined
  const one = vec(from.position).sub(vec(corner.position))
  const other = vec(to.position).sub(vec(corner.position))
  // Two actors in the same place have no direction between them, and
  // normalising a zero vector gives a NaN that spreads through the frame.
  if (one.lengthSq() < 1e-9 || other.lengthSq() < 1e-9) return undefined
  one.normalize()
  other.normalize()
  return {
    corner: corner.position,
    one,
    other,
    degrees: (Math.acos(THREE.MathUtils.clamp(one.dot(other), -1, 1)) * 180) / Math.PI,
  }
}

/** A plate that always faces the camera, with words that change. */
function liveLabel(width: number, font: string, color: string) {
  const live = liveTexture(512, 160)
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: live.texture, transparent: true, depthWrite: false }),
  )
  sprite.scale.set(width, width * (160 / 512), 1)
  return {
    sprite,
    say(text: string) {
      live.draw((c) => {
        c.fillStyle = color
        c.font = `600 96px "${font}", sans-serif`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(text, 256, 84, 480)
      })
    },
  }
}

/** A bar of unit length along +y, so only its turn and its length change. */
function bar(color: string, width: number) {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.3,
    roughness: 0.6,
  })
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(width / 2, width / 2, 1, 10), material)
  // Grown from its foot rather than its middle, so scaling it in y runs it
  // from one end to the other.
  shaft.geometry.translate(0, 0.5, 0)
  return { shaft, material }
}

export function buildMeasure(
  a: MeasureSpec,
  font = 'sans-serif',
): { root: THREE.Object3D; watch(seconds: number, stageAt: At): void } {
  const root = new THREE.Group()
  const { shaft, material } = bar(a.color, a.width)
  const ends = new THREE.InstancedMesh(new THREE.SphereGeometry(a.width * 1.6, 10, 8), material, 2)
  ends.frustumCulled = false
  root.add(shaft, ends)
  const label = a.label ? liveLabel(1.6, font, a.color) : undefined
  if (label) root.add(label.sprite)

  const up = new THREE.Vector3(0, 1, 0)
  const along = new THREE.Vector3()
  const place = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const one = new THREE.Vector3()
  const size = new THREE.Vector3(1, 1, 1)
  let said = ''

  return {
    root,
    watch(seconds, stageAt) {
      const span = spanBetween(a.from, a.to, seconds, stageAt)
      root.visible = !!span && span.distance > 1e-4
      if (!span || !root.visible) return
      const foot = vec(span.a).setY(span.a[1] + a.lift)
      const head = vec(span.b).setY(span.b[1] + a.lift)
      shaft.position.copy(foot)
      along.copy(head).sub(foot)
      shaft.quaternion.setFromUnitVectors(up, one.copy(along).normalize())
      shaft.scale.set(1, along.length(), 1)
      ends.setMatrixAt(0, place.compose(foot, turn, size))
      ends.setMatrixAt(1, place.compose(head, turn, size))
      ends.instanceMatrix.needsUpdate = true
      if (!label) return
      label.sprite.position
        .copy(foot)
        .add(head)
        .multiplyScalar(0.5)
        .setY((foot.y + head.y) / 2 + a.width * 6)
      // Redrawn only when the reading changes: at one decimal place a slow
      // move spends most of its frames on the same number.
      const text = `${span.distance.toFixed(a.digits)}${a.unit ? ` ${a.unit}` : ''}`
      if (text !== said) {
        label.say(text)
        said = text
      }
    },
  }
}

export function buildAngle(
  a: AngleSpec,
  font = 'sans-serif',
): { root: THREE.Object3D; watch(seconds: number, stageAt: At): void } {
  const root = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color: a.color,
    emissive: a.color,
    emissiveIntensity: 0.4,
    roughness: 0.6,
  })
  // The arc is beads rather than a line: a WebGL line is one pixel wide
  // whatever its material says, which is a hairline at 1080p and nothing at
  // all on a phone. A fixed count, moved each frame, allocates nothing.
  const beads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(a.width / 2, 8, 6),
    material,
    ARC_POINTS,
  )
  beads.frustumCulled = false
  const arms = [bar(a.color, a.width * 0.6), bar(a.color, a.width * 0.6)]
  root.add(beads, arms[0]!.shaft, arms[1]!.shaft)
  const label = a.label ? liveLabel(1.2, font, a.color) : undefined
  if (label) root.add(label.sprite)

  const up = new THREE.Vector3(0, 1, 0)
  const place = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3(1, 1, 1)
  const at = new THREE.Vector3()
  const swing = new THREE.Quaternion()
  const axis = new THREE.Vector3()
  const spoke = new THREE.Vector3()
  let said = ''

  return {
    root,
    watch(seconds, stageAt) {
      const found = angleBetween(a, seconds, stageAt)
      root.visible = !!found
      if (!found) return
      const corner = vec(found.corner)
      axis.copy(found.one).cross(found.other)
      // Two arms in line have no plane between them; stand the arc up in the
      // vertical one rather than letting a zero axis make everything NaN.
      if (axis.lengthSq() < 1e-9) axis.copy(up)
      axis.normalize()
      const radians = (found.degrees * Math.PI) / 180
      for (let i = 0; i < ARC_POINTS; i++) {
        swing.setFromAxisAngle(axis, (radians * i) / (ARC_POINTS - 1))
        spoke.copy(found.one).applyQuaternion(swing).multiplyScalar(a.radius)
        at.copy(corner).add(spoke)
        beads.setMatrixAt(i, place.compose(at, turn, size))
      }
      beads.instanceMatrix.needsUpdate = true
      for (const [i, arm] of arms.entries()) {
        const way = i === 0 ? found.one : found.other
        arm.shaft.position.copy(corner)
        arm.shaft.quaternion.setFromUnitVectors(up, way)
        arm.shaft.scale.set(1, a.radius * 1.25, 1)
      }
      if (!label) return
      swing.setFromAxisAngle(axis, radians / 2)
      label.sprite.position.copy(corner).add(
        spoke
          .copy(found.one)
          .applyQuaternion(swing)
          .multiplyScalar(a.radius * 1.45),
      )
      const text = `${Math.round(found.degrees)}°`
      if (text !== said) {
        label.say(text)
        said = text
      }
    },
  }
}

/**
 * The axes and the ground grid.
 *
 * Built once and never touched again: where the origin is does not depend on
 * the clock.
 */
export function buildAxes(a: AxesSpec, font = 'sans-serif'): { root: THREE.Object3D } {
  const root = new THREE.Group()
  if (a.grid > 0) {
    const squares = Math.max(1, Math.round(a.size * 2 * a.grid))
    const grid = new THREE.GridHelper(a.size * 2, squares, a.color, a.color)
    const material = grid.material as THREE.Material
    material.transparent = true
    material.opacity = 0.25
    root.add(grid)
  }
  const ways: [Vec3, string][] = [
    [[1, 0, 0], 'x'],
    [[0, 1, 0], 'y'],
    [[0, 0, 1], 'z'],
  ]
  for (const [way, name] of ways) {
    const { shaft } = bar(a.color, 0.03)
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec(way))
    shaft.scale.set(1, a.size, 1)
    root.add(shaft)
    const plate = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textTexture(128, 128, (c) => {
          c.fillStyle = a.color
          c.font = `600 88px "${font}", sans-serif`
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.fillText(name, 64, 70)
        }),
        transparent: true,
        depthWrite: false,
      }),
    )
    plate.scale.setScalar(0.5)
    plate.position.copy(vec(way).multiplyScalar(a.size + 0.35))
    root.add(plate)
    if (!a.ticks) continue
    // A mark every unit, so the axis is a ruler rather than a line. One
    // instanced mesh for all of them: an axis two hundred units long is six
    // hundred marks, and six hundred meshes is six hundred draw calls for
    // what is geometrically one shape repeated.
    const marks = Math.floor(a.size)
    if (marks < 1) continue
    const sample = bar(a.color, 0.05)
    const ticks = new THREE.InstancedMesh(sample.shaft.geometry, sample.material, marks)
    ticks.frustumCulled = false
    const place = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const tall = new THREE.Vector3(1, 0.12, 1)
    for (let i = 1; i <= marks; i++)
      ticks.setMatrixAt(i - 1, place.compose(vec(way).multiplyScalar(i), turn, tall))
    root.add(ticks)
  }
  return { root }
}
