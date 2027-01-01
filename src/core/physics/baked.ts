/**
 * A physics simulation, run once and written down.
 *
 * Every frame is a pure function of its time, and frames are drawn out of
 * order and in parallel segments. An iterative solver stepped per frame is
 * disqualified on contact: frame 600 drawn first would not match frame 600
 * drawn after 599. So the solver never runs at render time. It runs once, at
 * author time, and what it produced is read back here — a lookup and an
 * interpolation, which is pure by construction and costs nothing per frame.
 *
 * This file holds the half that runs during a render, and it knows nothing
 * about any solver: no import of one, and none on the render path. What
 * produced the table is the baker's business (`scripts/bake-physics.mjs`),
 * and a table baked by anything else that fills this shape reads the same.
 */

/** Where one body is, and how it is turned, at one sample. */
export type BakedPose = {
  /** x, y, z. */
  p: [number, number, number]
  /** Quaternion x, y, z, w. Stored rather than Euler angles, because two
   * Euler poses cannot be interpolated without the turn going the long way
   * round or through a gimbal. */
  q: [number, number, number, number]
}

export type BakedTable = {
  /** Samples a second. The bake's own step may be finer; this is what it kept. */
  rate: number
  /** How long the simulation ran. After this the last sample holds. */
  seconds: number
  /** Actor id to its samples, one per 1/rate, from t = 0. */
  bodies: Record<string, BakedPose[]>
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/**
 * The short way round between two rotations.
 *
 * Negating one side when they point away from each other is the whole trick:
 * without it a body two thirds of the way through a tumble spins most of the
 * way back before arriving, which looks like the solver broke rather than
 * like the interpolation did.
 */
export function slerp(
  a: [number, number, number, number],
  b: [number, number, number, number],
  k: number,
): [number, number, number, number] {
  let [bx, by, bz, bw] = b
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw
  if (dot < 0) {
    bx = -bx
    by = -by
    bz = -bz
    bw = -bw
    dot = -dot
  }
  // Near-parallel: sin(theta) goes to zero and the general form divides by it.
  // Straight-line blend is within floating-point noise of the arc here anyway.
  if (dot > 0.9995) {
    const out: [number, number, number, number] = [
      lerp(a[0], bx, k),
      lerp(a[1], by, k),
      lerp(a[2], bz, k),
      lerp(a[3], bw, k),
    ]
    const n = Math.hypot(...out) || 1
    return [out[0] / n, out[1] / n, out[2] / n, out[3] / n]
  }
  const theta = Math.acos(dot)
  const sin = Math.sin(theta)
  const wa = Math.sin((1 - k) * theta) / sin
  const wb = Math.sin(k * theta) / sin
  return [a[0] * wa + bx * wb, a[1] * wa + by * wb, a[2] * wa + bz * wb, a[3] * wa + bw * wb]
}

/**
 * A quaternion as the YXZ Euler angles the stage applies.
 *
 * YXZ because that is the order `root.rotation.order` is set to: turn, then
 * tilt, then roll. Converting here rather than widening ActorState keeps the
 * bake a detail of where an actor is, not a change to what an actor is.
 */
export function toEulerYXZ(q: [number, number, number, number]): {
  rotate: number
  tilt: number
  roll: number
} {
  const [x, y, z, w] = q
  // Rotation matrix entries needed for YXZ extraction.
  const m12 = 2 * (y * z - w * x)
  const m22 = 1 - 2 * (x * x + y * y)
  const m02 = 2 * (x * z + w * y)
  const m10 = 2 * (x * y + w * z)
  const m11 = 1 - 2 * (x * x + z * z)
  const tilt = Math.asin(-Math.max(-1, Math.min(1, m12)))
  // Looking straight up or down: the turn and the roll become the same axis,
  // so the roll is given to the turn and the roll set to zero rather than
  // letting both jitter against each other.
  if (Math.abs(m12) < 0.9999999)
    return { tilt, rotate: Math.atan2(m02, m22), roll: Math.atan2(m10, m11) }
  return { tilt, rotate: Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z)), roll: 0 }
}

/**
 * Where a body is at time `t`, between the samples either side of it.
 *
 * Before the bake starts, the first sample; after it ends, the last one, which
 * is the body at rest. Neither extrapolates: a bake says what happened for as
 * long as it was run, and guessing past that is how a settled heap starts
 * drifting through the floor.
 */
export function sampleAt(
  table: BakedTable,
  id: string,
  t: number,
): { position: [number, number, number]; rotate: number; tilt: number; roll: number } | undefined {
  // hasOwn and not a plain lookup: the actor schema allows an id of
  // "constructor", and that walks up to Object's own, whose `length` of 1
  // passes a truthiness check and then throws on the first pose that is not
  // there. An actor the bake does not know must keep its timeline state.
  if (!Object.hasOwn(table.bodies, id)) return undefined
  const poses = table.bodies[id]
  if (!poses?.length) return undefined
  const at = Math.max(0, t) * table.rate
  const i = Math.min(poses.length - 1, Math.floor(at))
  const j = Math.min(poses.length - 1, i + 1)
  const a = poses[i]
  const b = poses[j]
  const k = i === j ? 0 : Math.min(1, at - i)
  return {
    position: [lerp(a.p[0], b.p[0], k), lerp(a.p[1], b.p[1], k), lerp(a.p[2], b.p[2], k)],
    ...toEulerYXZ(slerp(a.q, b.q, k)),
  }
}

/** Whether a table is the shape this reads, for one loaded off disk. */
export function isBakedTable(value: unknown): value is BakedTable {
  const t = value as BakedTable | null
  const triple = (v: unknown, n: number) =>
    Array.isArray(v) &&
    v.length === n &&
    v.every((x) => typeof x === 'number' && Number.isFinite(x))
  return (
    !!t &&
    typeof t.rate === 'number' &&
    t.rate > 0 &&
    typeof t.seconds === 'number' &&
    !!t.bodies &&
    typeof t.bodies === 'object' &&
    Object.values(t.bodies).every(
      (poses) => Array.isArray(poses) && poses.every((x) => triple(x?.p, 3) && triple(x?.q, 4)),
    )
  )
}
