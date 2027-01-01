// @vitest-environment happy-dom
import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import { buildParticles, particleAt, seedsOf, type ParticlesSpec } from './particles'

const spec = (over: Partial<ParticlesSpec> = {}): ParticlesSpec => ({
  count: 24,
  life: 2,
  speed: 1,
  spread: 45,
  direction: [0, 1, 0],
  gravity: -1,
  spawn: 0,
  size: 0.2,
  growTo: 1,
  color: '#f2c14e',
  fade: true,
  glow: true,
  burst: false,
  seed: 1,
  ...over,
})

const positionsAt = (mesh: THREE.InstancedMesh) => {
  const m = new THREE.Matrix4()
  const out: THREE.Vector3[] = []
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m)
    out.push(new THREE.Vector3().setFromMatrixPosition(m))
  }
  return out
}

describe('particles', () => {
  test('the same second draws the same picture, whatever was drawn before it', () => {
    const one = buildParticles(spec())
    const other = buildParticles(spec())
    // Walked forward through a scene, against a single jump to the same
    // moment. A system that stepped from the frame before would disagree.
    for (const t of [0.1, 0.4, 0.9, 1.3, 2.7]) one.tick(t)
    other.tick(2.7)
    const walked = positionsAt(one.root.children[0] as THREE.InstancedMesh)
    const jumped = positionsAt(other.root.children[0] as THREE.InstancedMesh)
    walked.forEach((p, i) => expect(p.distanceTo(jumped[i]!)).toBeLessThan(1e-9))
  })

  test('a seed is what makes one spray different from another', () => {
    const [a] = seedsOf(spec())
    const [b] = seedsOf(spec({ seed: 2 }))
    expect(a!.velocity.equals(b!.velocity)).toBe(false)
    // And the same seed is the same spray, on any machine and in any frame.
    expect(seedsOf(spec())[0]!.velocity.equals(a!.velocity)).toBe(true)
  })

  test('they go the way they were pointed, within the spread', () => {
    const sideways = seedsOf(spec({ direction: [1, 0, 0], spread: 20 }))
    for (const s of sideways) {
      const along = s.velocity
        .clone()
        .normalize()
        .dot(new THREE.Vector3(1, 0, 0))
      // Inside 10 degrees of the axis, which is half of a 20-degree cone.
      expect(along).toBeGreaterThan(Math.cos((10 * Math.PI) / 180) - 1e-6)
    }
  })

  test('gravity pulls them down, and a particle falls further the longer it is out', () => {
    const [seed] = seedsOf(spec({ spread: 0, speed: 0, count: 1, life: 10 }))
    const early = particleAt(seed!, -10, 0.2, true)!
    const late = particleAt(seed!, -10, 1, true)!
    expect(late.at.y).toBeLessThan(early.at.y)
    // ½gt², read off the closed form rather than accumulated.
    expect(late.at.y - seed!.start.y).toBeCloseTo(-5, 5)
  })

  test('a stream starts again; a burst happens once', () => {
    const [streamed] = seedsOf(spec({ count: 1, burst: false }))
    const [burst] = seedsOf(spec({ count: 1, burst: true }))
    const old = streamed!.life * 3 + 0.1
    expect(particleAt(streamed!, 0, old, false)).toBeDefined()
    expect(particleAt(burst!, 0, old, true)).toBeUndefined()
  })

  test('a stream is already running when the scene opens', () => {
    // Births are staggered back through one life, so the first frame shows a
    // spray rather than every particle sitting on the emitter.
    const spread = seedsOf(spec({ count: 8 })).map((s) => particleAt(s, -1, 0, false)!.at.length())
    expect(Math.max(...spread)).toBeGreaterThan(0.2)
  })

  test('one draw call whatever the count, and every particle placed', () => {
    const many = buildParticles(spec({ count: 200 }))
    const mesh = many.root.children[0] as THREE.InstancedMesh
    expect(many.root.children).toHaveLength(1)
    expect(mesh.count).toBe(200)
    many.tick(1)
    expect(positionsAt(mesh).filter((p) => p.lengthSq() > 0).length).toBeGreaterThan(150)
  })
})
