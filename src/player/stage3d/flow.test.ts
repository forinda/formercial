// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import { STRIP, buildFlow, offsetAt, repeatsAlong, strip, type FlowSpec } from './flow'

const spec = (over: Partial<FlowSpec> = {}): FlowSpec => ({
  path: [
    [0, 0, 0],
    [4, 0, 0],
    [8, 0, 0],
  ],
  radius: 0.12,
  speed: 1,
  pattern: 'dash',
  step: 0.8,
  color: '#7fd1b9',
  glow: 1.5,
  closed: false,
  ...over,
})

const alpha = (bytes: Uint8Array) => [...bytes.filter((_, i) => i % 4 === 3)]

describe('where the pattern sits', () => {
  test('a function of the moment, not of what came before', () => {
    // The whole reason this idiom is allowed: frames are drawn out of order.
    const forwards = [0, 0.3, 1.1, 7.25].map((t) => offsetAt(t, 1.5, 0.8))
    const backwards = [7.25, 1.1, 0.3, 0].map((t) => offsetAt(t, 1.5, 0.8)).reverse()
    expect(forwards).toEqual(backwards)
  })

  test('one step of path per step of pattern, per second, at speed 1', () => {
    // Distance around the repeat, since 0 and 1 are the same picture and a
    // float lands on either side of the join.
    const round = (x: number) => Math.min(x, 1 - x)
    expect(offsetAt(0, 1, 0.8)).toBe(0)
    expect(offsetAt(0.4, 1, 0.8)).toBeCloseTo(0.5, 10)
    // A whole step on is the same picture again.
    expect(round(offsetAt(0.8, 1, 0.8))).toBeCloseTo(0, 10)
    expect(round(offsetAt(2.4, 1, 0.8))).toBeCloseTo(0, 10)
  })

  test('negative speed is a direction, and stays in range', () => {
    for (const t of [0.1, 3, 17.5]) {
      const back = offsetAt(t, -2, 0.5)
      expect(back).toBeGreaterThanOrEqual(0)
      expect(back).toBeLessThan(1)
    }
    expect(offsetAt(0.125, -2, 0.5)).toBeCloseTo(0.5, 10)
  })

  test('and it never grows without bound, however long the scene', () => {
    expect(offsetAt(3600, 7, 0.3)).toBeGreaterThanOrEqual(0)
    expect(offsetAt(3600, 7, 0.3)).toBeLessThan(1)
  })
})

describe('the strip the pattern is drawn with', () => {
  test('a dash is a packet and a gap, with soft ends', () => {
    const a = alpha(strip('dash', new THREE.Color('#7fd1b9')))
    expect(a).toHaveLength(STRIP)
    // Opaque in the middle of the packet, clear in the middle of the gap.
    expect(a[STRIP / 4]).toBe(255)
    expect(a[(STRIP * 3) / 4]).toBe(0)
    // And it ramps rather than cutting, at both ends of the packet.
    expect(a[0]).toBeGreaterThan(0)
    expect(a[0]).toBeLessThan(255)
    expect(a[STRIP / 2 - 1]).toBeLessThan(255)
  })

  test('a stream never goes out, so it reads as current', () => {
    const a = alpha(strip('stream', new THREE.Color('#7fd1b9')))
    expect(Math.min(...a)).toBeGreaterThan(0)
    expect(Math.max(...a)).toBe(255)
  })

  test('the colour is the colour asked for, not a darker one', () => {
    // A THREE.Color holds linear values; texture bytes are sRGB. Writing the
    // linear ones would send #ff8000 to the screen as roughly #ff3700.
    const bytes = strip('dash', new THREE.Color('#ff8000'))
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([255, 128, 0])
  })

  test('the pattern repeats along the path, not once over it', () => {
    expect(repeatsAlong(8, 0.8)).toBe(10)
    // Never zero: a tube shorter than one step still shows something.
    expect(repeatsAlong(0.1, 5)).toBe(1)
  })
})

describe('what gets built', () => {
  test('a tube, and a pipe only when one is asked for', () => {
    expect(buildFlow(spec()).root.children).toHaveLength(1)
    expect(buildFlow(spec({ pipe: '#334155' })).root.children).toHaveLength(2)
  })

  test('nothing in it moves: only the offset changes', () => {
    const { root, tick } = buildFlow(spec())
    const mesh = root.children.at(-1) as THREE.Mesh
    const before = (mesh.geometry.attributes.position.array as Float32Array).slice(0, 12)
    tick(3.7)
    const after = (mesh.geometry.attributes.position.array as Float32Array).slice(0, 12)
    expect([...after]).toEqual([...before])
    const map = (mesh.material as THREE.MeshStandardMaterial).map!
    expect(map.offset.x).toBeCloseTo(-offsetAt(3.7, 1, 0.8), 10)
  })

  test('the same time gives the same frame, whenever it is asked for', () => {
    const { root, tick } = buildFlow(spec())
    const map = ((root.children.at(-1) as THREE.Mesh).material as THREE.MeshStandardMaterial).map!
    tick(2)
    const at2 = map.offset.x
    tick(9.5)
    tick(2)
    expect(map.offset.x).toBe(at2)
  })

  test('a closed path joins up', () => {
    const open = buildFlow(spec()).root.children.at(-1) as THREE.Mesh
    const loop = buildFlow(spec({ closed: true })).root.children.at(-1) as THREE.Mesh
    expect(loop.geometry.attributes.position.count).not.toBe(
      open.geometry.attributes.position.count,
    )
  })
})
