// Smoke, sparks, dust, rain: many small things, none of which remember
// anything.
//
// A particle system is normally a loop that steps every particle from where it
// was last frame, which is exactly the thing this renderer cannot have — it
// draws frame 300 without having drawn 299, and in pieces on several machines
// at once. So each particle's place here is a closed-form function of its own
// seed and the time: position = start + velocity·u + ½·gravity·u², with `u`
// the seconds since that particle last began. Nothing is carried between
// frames, so there is nothing to get out of step.
import * as THREE from 'three'
import { textTexture } from './text'

export interface ParticlesSpec {
  count: number
  life: number
  speed: number
  spread: number
  direction: [number, number, number]
  gravity: number
  spawn: number
  size: number
  growTo: number
  color: string
  fade: boolean
  glow: boolean
  burst: boolean
  seed: number
}

/**
 * The stand-in for randomness, as `transitions.ts` has it.
 *
 * Deterministic and cheap: the same seed is the same number on every machine
 * and in every frame, which is the whole point — a `Math.random()` here would
 * give a different spray to the preview, the render, and each segment of a
 * render that ran in parallel.
 */
const seeded = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

const rgbOf = (hex: string) => {
  const full = hex.length < 6 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1)
  return [0, 1, 2].map((i) => parseInt(full.slice(i * 2, i * 2 + 2), 16))
}

/**
 * A soft round dot, drawn once and used by every particle.
 *
 * The falloff starts at the middle rather than part-way out: a gradient that
 * holds full opacity to a radius draws a disc with a visible edge, which on a
 * puff of smoke reads as a bubble.
 */
function dot(color: string): THREE.Texture {
  const [r, g, b] = rgbOf(color)
  return textTexture(64, 64, (c) => {
    const glow = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    glow.addColorStop(0, `rgba(${r},${g},${b},1)`)
    glow.addColorStop(0.35, `rgba(${r},${g},${b},.55)`)
    glow.addColorStop(0.7, `rgba(${r},${g},${b},.15)`)
    glow.addColorStop(1, `rgba(${r},${g},${b},0)`)
    c.fillStyle = glow
    c.beginPath()
    c.arc(32, 32, 32, 0, Math.PI * 2)
    c.fill()
  })
}

/**
 * One particle's direction, start and birth, fixed for the life of the scene.
 *
 * The spread is applied about the given direction rather than about the
 * vertical, so a sideways jet sprays sideways.
 */
export function seedsOf(a: ParticlesSpec) {
  const axis = new THREE.Vector3(...a.direction)
  if (axis.lengthSq() === 0) axis.set(0, 1, 0)
  axis.normalize()
  // A frame around the axis: any two directions at right angles to it will do,
  // and a vector that is not parallel to it gives one.
  const side = new THREE.Vector3(1, 0, 0)
  if (Math.abs(axis.dot(side)) > 0.9) side.set(0, 0, 1)
  const right = new THREE.Vector3().crossVectors(axis, side).normalize()
  const up = new THREE.Vector3().crossVectors(right, axis).normalize()
  const half = (a.spread / 2) * (Math.PI / 180)

  return Array.from({ length: a.count }, (_, i) => {
    const r1 = seeded(a.seed * 31 + i * 7 + 1)
    const r2 = seeded(a.seed * 17 + i * 13 + 2)
    const r3 = seeded(a.seed * 53 + i * 19 + 3)
    const r4 = seeded(a.seed * 11 + i * 23 + 4)
    // Even over the cone's cap, so a wide spread is not crowded at its middle.
    const tilt = Math.acos(1 - r1 * (1 - Math.cos(half)))
    const turn = r2 * Math.PI * 2
    const direction = axis
      .clone()
      .multiplyScalar(Math.cos(tilt))
      .addScaledVector(right, Math.sin(tilt) * Math.cos(turn))
      .addScaledVector(up, Math.sin(tilt) * Math.sin(turn))
    return {
      velocity: direction.multiplyScalar(a.speed * (0.6 + 0.8 * r3)),
      start: new THREE.Vector3(
        (seeded(a.seed + i * 3 + 5) - 0.5) * 2 * a.spawn,
        (seeded(a.seed + i * 5 + 6) - 0.5) * 2 * a.spawn,
        (seeded(a.seed + i * 9 + 7) - 0.5) * 2 * a.spawn,
      ),
      // A stream staggers its births through one life, so it is already
      // running at t = 0; a burst starts them all together.
      born: a.burst ? 0 : -(i / a.count) * a.life,
      // Lives differ a little, or the whole spray blinks at once.
      life: a.life * (0.75 + 0.5 * r4),
    }
  })
}

/** Where one particle is, and how far through its life, at a moment. */
export function particleAt(
  seed: ReturnType<typeof seedsOf>[number],
  gravity: number,
  seconds: number,
  burst: boolean,
): { at: THREE.Vector3; through: number } | undefined {
  const since = seconds - seed.born
  if (since < 0) return undefined
  // A stream starts again; a burst happens once and is gone.
  if (burst && since > seed.life) return undefined
  const u = burst ? since : since % seed.life
  const at = seed.start
    .clone()
    .addScaledVector(seed.velocity, u)
    .add(new THREE.Vector3(0, 0.5 * gravity * u * u, 0))
  return { at, through: u / seed.life }
}

/**
 * The whole spray as one instanced mesh: one draw call whatever the count.
 *
 * `tick` is given the time and nothing else, and writes every instance from
 * it, so the same second always draws the same picture.
 */
export function buildParticles(a: ParticlesSpec): {
  root: THREE.Object3D
  tick(seconds: number): void
} {
  const root = new THREE.Group()
  const seeds = seedsOf(a)
  const material = new THREE.MeshBasicMaterial({
    map: dot(a.color),
    transparent: true,
    depthWrite: false,
    // Sparks and fire add their light together; smoke and dust do not, and
    // additive smoke saturates to white the moment two puffs overlap.
    blending: a.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  // Per-particle opacity, which instancing does not come with: `instanceColor`
  // is three channels and no alpha, and multiplying the colour down only looks
  // like a fade where the background is black.
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(a.count).fill(1), 1)
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `attribute float aAlpha;\nvarying float vAlpha;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vAlpha = aAlpha;',
      )
    shader.fragmentShader = `varying float vAlpha;\n${shader.fragmentShader}`.replace(
      '#include <dithering_fragment>',
      '#include <dithering_fragment>\n  gl_FragColor.a *= vAlpha;',
    )
  }
  const geometry = new THREE.PlaneGeometry(1, 1)
  geometry.setAttribute('aAlpha', alpha)
  const mesh = new THREE.InstancedMesh(geometry, material, a.count)
  mesh.frustumCulled = false
  root.add(mesh)

  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const hidden = new THREE.Vector3(0, 0, 0)

  return {
    root,
    tick(seconds) {
      for (let i = 0; i < seeds.length; i++) {
        const now = particleAt(seeds[i]!, a.gravity, seconds, a.burst)
        if (!now) {
          // Scaled to nothing rather than removed: an instanced mesh has a
          // fixed count, and a zero-size quad costs nothing to miss.
          m.compose(hidden, q, hidden)
          mesh.setMatrixAt(i, m)
          alpha.setX(i, 0)
          continue
        }
        const size = a.size * (1 + (a.growTo - 1) * now.through)
        scale.set(size, size, size)
        m.compose(now.at, q, scale)
        mesh.setMatrixAt(i, m)
        alpha.setX(i, a.fade ? 1 - now.through : 1)
      }
      mesh.instanceMatrix.needsUpdate = true
      alpha.needsUpdate = true
    },
  }
}
