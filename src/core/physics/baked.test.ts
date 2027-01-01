import { describe, expect, test } from 'vitest'
import { type BakedTable, isBakedTable, sampleAt, slerp, toEulerYXZ } from './baked'

const flat: [number, number, number, number] = [0, 0, 0, 1]
/** A quaternion for a turn of `a` radians about `axis`. */
const about = (axis: [number, number, number], a: number): [number, number, number, number] => {
  const s = Math.sin(a / 2)
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]
}

const table = (poses: { p: [number, number, number]; q: [number, number, number, number] }[]) =>
  ({ rate: 1, seconds: poses.length - 1, bodies: { brick: poses } }) satisfies BakedTable

describe('reading a baked simulation back', () => {
  test('a sample on the nail is that sample', () => {
    const t = table([
      { p: [0, 10, 0], q: flat },
      { p: [0, 5, 0], q: flat },
    ])
    expect(sampleAt(t, 'brick', 0)?.position).toEqual([0, 10, 0])
    expect(sampleAt(t, 'brick', 1)?.position).toEqual([0, 5, 0])
  })

  test('between two samples it interpolates', () => {
    const t = table([
      { p: [0, 10, 0], q: flat },
      { p: [0, 0, 0], q: flat },
    ])
    expect(sampleAt(t, 'brick', 0.25)?.position[1]).toBeCloseTo(7.5, 9)
    expect(sampleAt(t, 'brick', 0.5)?.position[1]).toBeCloseTo(5, 9)
  })

  test('after the bake ends the last sample holds, and never extrapolates', () => {
    // A settled heap that kept extrapolating would sink through the floor,
    // which is the one failure that looks like the solver was wrong.
    const t = table([
      { p: [0, 10, 0], q: flat },
      { p: [0, 0, 0], q: flat },
    ])
    for (const at of [1, 2, 50, 1e6]) expect(sampleAt(t, 'brick', at)?.position).toEqual([0, 0, 0])
  })

  test('before it starts, the first sample, so a negative time is not a hole', () => {
    const t = table([
      { p: [1, 2, 3], q: flat },
      { p: [0, 0, 0], q: flat },
    ])
    expect(sampleAt(t, 'brick', -5)?.position).toEqual([1, 2, 3])
  })

  test('a body the bake does not know is undefined, not the origin', () => {
    // Undefined lets the caller leave the actor where its timeline put it.
    // Returning [0,0,0] would silently teleport every unbaked actor.
    expect(sampleAt(table([{ p: [0, 0, 0], q: flat }]), 'nobody', 0)).toBeUndefined()
  })

  test('one sample is a pose, not a crash', () => {
    expect(sampleAt(table([{ p: [4, 5, 6], q: flat }]), 'brick', 9)?.position).toEqual([4, 5, 6])
  })
})

describe('turning between two rotations', () => {
  test('it takes the short way round', () => {
    // 350 degrees to 10 degrees is a 20 degree turn forward, not 340 back.
    const a = about([0, 1, 0], (350 * Math.PI) / 180)
    const b = about([0, 1, 0], (370 * Math.PI) / 180)
    const mid = toEulerYXZ(slerp(a, b, 0.5)).rotate
    const from = toEulerYXZ(a).rotate
    expect(Math.abs(mid - from)).toBeLessThan((15 * Math.PI) / 180)
  })

  test('the ends are the ends', () => {
    const a = about([1, 0, 0], 0.3)
    const b = about([0, 0, 1], 1.1)
    expect(slerp(a, b, 0).map((x) => +x.toFixed(9))).toEqual(a.map((x) => +x.toFixed(9)))
    expect(slerp(a, b, 1).map((x) => +x.toFixed(9))).toEqual(b.map((x) => +x.toFixed(9)))
  })

  test('it stays a unit quaternion all the way across', () => {
    // A drifting length shows up as an actor quietly growing or shrinking.
    const a = about([0.6, 0.8, 0], 2.4)
    const b = about([0, 0.6, 0.8], -1.9)
    for (let k = 0; k <= 1; k += 0.05) expect(Math.hypot(...slerp(a, b, k))).toBeCloseTo(1, 9)
  })

  test('two rotations that are nearly the same still interpolate', () => {
    // The general form divides by sin(theta), which is zero here.
    const a = about([0, 1, 0], 1)
    const b = about([0, 1, 0], 1 + 1e-9)
    expect(Math.hypot(...slerp(a, b, 0.5))).toBeCloseTo(1, 9)
  })
})

describe('a quaternion as the angles the stage applies', () => {
  test('no rotation is no angles', () => {
    // toBeCloseTo, not toEqual: asin(-0) is -0, which is the same rotation and
    // a different value.
    const out = toEulerYXZ(flat)
    expect(out.rotate).toBeCloseTo(0, 12)
    expect(out.tilt).toBeCloseTo(0, 12)
    expect(out.roll).toBeCloseTo(0, 12)
  })

  test('a turn about each axis lands on that axis alone', () => {
    expect(toEulerYXZ(about([0, 1, 0], 0.7)).rotate).toBeCloseTo(0.7, 9)
    expect(toEulerYXZ(about([1, 0, 0], 0.4)).tilt).toBeCloseTo(0.4, 9)
    expect(toEulerYXZ(about([0, 0, 1], 0.5)).roll).toBeCloseTo(0.5, 9)
  })

  test('straight up does not jitter between turn and roll', () => {
    // Tilted a quarter turn, the turn and the roll are the same axis. The roll
    // is given to the turn rather than letting both chase each other.
    const out = toEulerYXZ(about([1, 0, 0], Math.PI / 2))
    expect(out.tilt).toBeCloseTo(Math.PI / 2, 6)
    expect(out.roll).toBe(0)
  })
})

describe('a table loaded off disk', () => {
  test('the shape this reads is accepted', () => {
    expect(isBakedTable({ rate: 60, seconds: 1, bodies: { a: [{ p: [0, 0, 0], q: flat }] } })).toBe(
      true,
    )
    expect(isBakedTable({ rate: 60, seconds: 1, bodies: {} })).toBe(true)
  })

  test('anything else is refused rather than read as a hole', () => {
    expect(isBakedTable(null)).toBe(false)
    expect(isBakedTable({ rate: 0, seconds: 1, bodies: {} })).toBe(false)
    expect(isBakedTable({ rate: 60, seconds: 1, bodies: { a: [{ p: [0, 0], q: flat }] } })).toBe(
      false,
    )
    expect(
      isBakedTable({ rate: 60, seconds: 1, bodies: { a: [{ p: [0, 0, 0], q: [0, 0, 1] }] } }),
    ).toBe(false)
    // NaN reads as a number and poisons every frame it touches.
    expect(
      isBakedTable({ rate: 60, seconds: 1, bodies: { a: [{ p: [0, Number.NaN, 0], q: flat }] } }),
    ).toBe(false)
  })
})

describe('why the table exists at all', () => {
  test('reading it is order-independent, which a solver is not', () => {
    // The purity contract: frames are drawn out of order and in parallel
    // segments, so asking for t = 2 first must give what asking for it last
    // gives. A stepped solver cannot promise that; a lookup cannot break it.
    const poses = Array.from({ length: 200 }, (_, i) => ({
      p: [Math.sin(i * 0.3) * 2, 12 - i * 0.05, Math.cos(i * 0.21)] as [number, number, number],
      q: [Math.sin(i * 0.11), 0, 0, Math.cos(i * 0.11)] as [number, number, number, number],
    }))
    const t: BakedTable = { rate: 60, seconds: poses.length / 60, bodies: { brick: poses } }
    const times = Array.from({ length: 120 }, (_, i) => i * 0.027)
    const forwards = times.map((x) => sampleAt(t, 'brick', x))
    const backwards = [...times]
      .reverse()
      .map((x) => sampleAt(t, 'brick', x))
      .reverse()
    const shuffled = [...times]
      .map((x) => ({ x, k: Math.sin(x * 97.3) }))
      .sort((a, b) => a.k - b.k)
      .map(({ x }) => [x, sampleAt(t, 'brick', x)] as const)
    expect(backwards).toEqual(forwards)
    for (const [x, got] of shuffled) expect(got).toEqual(forwards[times.indexOf(x)])
  })
})

describe('a name the bake does not own', () => {
  const table: BakedTable = {
    rate: 60,
    seconds: 1,
    bodies: { brick: [{ p: [0, 1, 0], q: [0, 0, 0, 1] }] },
  }

  test('an unbaked actor keeps its own state', () => {
    expect(sampleAt(table, 'shelf', 0)).toBeUndefined()
  })

  test('a name off the prototype chain is not a body', () => {
    // The actor schema allows "constructor", and `bodies.constructor` is
    // Object's own: truthy, with a length of 1, so a plain lookup sails past
    // the guard and then throws reading a pose that was never there.
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty'])
      expect(sampleAt(table, name, 0)).toBeUndefined()
  })
})
