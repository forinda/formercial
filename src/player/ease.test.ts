// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { clamp, ease, EASES, type Ease } from './ease'

const NAMES = Object.keys(EASES) as Ease[]

describe('the easing vocabulary', () => {
  test('every curve starts at 0 and arrives at exactly 1', () => {
    // Arrival is exact, because a curve that lands at 0.98 leaves whatever it
    // moved 2 % short of its place and that only shows at the end of the move.
    // The start is only held to floating-point: `back` is a polynomial whose
    // terms cancel to 2e-16 at zero, which no pixel can tell from zero.
    for (const name of NAMES) {
      expect(EASES[name](0), name).toBeCloseTo(0, 12)
      expect(EASES[name](1), name).toBe(1)
    }
  })

  test('nothing returns a value that is not a number', () => {
    for (const name of NAMES) {
      for (let x = 0; x <= 1; x += 1 / 64) {
        expect(Number.isFinite(EASES[name](x)), `${name} at ${x}`).toBe(true)
      }
    }
  })

  test('the curves that must stay within 0..1 do', () => {
    // These drive opacity and progress, where above 1 or below 0 is invalid.
    for (const name of ['linear', 'in', 'out', 'inout', 'softOut'] as Ease[]) {
      for (let x = 0; x <= 1; x += 1 / 64) {
        const y = EASES[name](x)
        expect(y, `${name} at ${x}`).toBeGreaterThanOrEqual(0)
        expect(y, `${name} at ${x}`).toBeLessThanOrEqual(1)
      }
    }
  })

  test('back and spring overshoot, which is the point of them', () => {
    const peak = (name: Ease) =>
      Math.max(...Array.from({ length: 101 }, (_, i) => EASES[name](i / 100)))
    expect(peak('back')).toBeGreaterThan(1)
    expect(peak('spring')).toBeGreaterThan(1)
  })

  test('reveal keeps cubic-out, so nothing already on screen changes feel', () => {
    // The issue's one condition. These are the values reveal drew before the
    // curves moved into this module.
    expect(EASES.out(0.25)).toBeCloseTo(0.578125, 6)
    expect(EASES.out(0.5)).toBeCloseTo(0.875, 6)
    expect(EASES.out(0.75)).toBeCloseTo(0.984375, 6)
    // And the transitions keep their gentler quadratic, which is not the same curve.
    expect(EASES.softOut(0.5)).toBeCloseTo(0.75, 6)
  })

  test('ease() takes a fraction from outside 0..1', () => {
    expect(ease('out', -1)).toBe(0)
    expect(ease('out', 2)).toBe(1)
    expect(clamp(1.5)).toBe(1)
  })
})
