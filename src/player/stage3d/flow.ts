// Something moving along a path, without anything moving.
//
// A tube is built once around the path. What changes with time is where the
// pattern drawn on it sits: the texture's offset, which is a closed form in t.
// Nothing accumulates, so frame 300 can be drawn before frame 12 and look the
// same either way — which is the contract the whole renderer rests on, and the
// reason a solver cannot drive frames directly (#133).
//
// The pattern itself is a strip of pixels made here rather than drawn on a
// canvas: no document, no 2D context, the same bytes on every machine, and a
// test can read them.
import * as THREE from 'three'

/** How many pixels one repeat of the pattern is drawn with. */
export const STRIP = 64

/**
 * The strip, as RGBA bytes.
 *
 * `dash` is a packet and a gap, with a few pixels of fade at each end so the
 * edges do not crawl when the tube is small on screen. `stream` is one band
 * that rises and falls, which reads as current rather than as things.
 */
export function strip(pattern: 'dash' | 'stream', color: THREE.Color): Uint8Array {
  const bytes = new Uint8Array(STRIP * 4)
  // Bytes in a texture are sRGB, and a THREE.Color holds linear values: write
  // the linear ones and every flow comes out darker than the colour asked for
  // (#ff8000 would reach the screen as #ff3700). The texture below says sRGB
  // so three converts them back the same way it does for any image.
  const srgb = color.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  const r = Math.round(srgb.r * 255)
  const g = Math.round(srgb.g * 255)
  const b = Math.round(srgb.b * 255)
  const fade = 6
  for (let i = 0; i < STRIP; i++) {
    const at = i / STRIP
    let alpha: number
    if (pattern === 'stream') {
      // Smooth, and never fully out: current is continuous.
      alpha = 0.25 + 0.75 * (0.5 - 0.5 * Math.cos(at * Math.PI * 2))
    } else {
      // Half on, half off, with a short ramp at each edge.
      const half = STRIP / 2
      alpha = i < half ? 1 : 0
      const into = Math.min(i, half - 1 - i)
      if (i < half && into < fade) alpha = (into + 1) / (fade + 1)
    }
    bytes[i * 4] = r
    bytes[i * 4 + 1] = g
    bytes[i * 4 + 2] = b
    bytes[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
  }
  return bytes
}

/**
 * Where the pattern sits at `seconds`, as a fraction of one repeat.
 *
 * Wrapped into [0, 1) so a long scene cannot drift into the range where a
 * float stops counting evenly: at 30 fps an hour in, an unwrapped offset is
 * still exact, but a project left running on a screen is not an hour.
 */
export function offsetAt(seconds: number, speed: number, step: number): number {
  const repeats = (seconds * speed) / step
  return repeats - Math.floor(repeats)
}

/** How many times the pattern repeats along a path of this length. */
export const repeatsAlong = (length: number, step: number) => Math.max(1, Math.round(length / step))

export interface FlowSpec {
  path: [number, number, number][]
  radius: number
  speed: number
  pattern: 'dash' | 'stream'
  step: number
  color: string
  pipe?: string
  glow: number
  closed: boolean
}

/**
 * The tube, the pattern on it, and the one thing that changes with time.
 *
 * Two tubes when there is a pipe: the flow sits just inside it, so the pipe
 * reads as something the flow is in rather than a second moving thing.
 */
export function buildFlow(a: FlowSpec): {
  root: THREE.Object3D
  tick(seconds: number): void
} {
  const root = new THREE.Group()
  const curve = new THREE.CatmullRomCurve3(
    a.path.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    a.closed,
  )
  const length = curve.getLength()
  const along = Math.min(600, Math.max(24, Math.ceil(length * 4)))
  const color = new THREE.Color(a.color)

  const texture = new THREE.DataTexture(strip(a.pattern, color), STRIP, 1, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.repeat.set(repeatsAlong(length, a.step), 1)
  texture.needsUpdate = true

  if (a.pipe) {
    const shell = new THREE.Mesh(
      new THREE.TubeGeometry(curve, along, a.radius * 1.35, 12, a.closed),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(a.pipe),
        roughness: 0.35,
        metalness: 0,
        transmission: 0.6,
        thickness: a.radius,
        side: THREE.DoubleSide,
      }),
    )
    shell.castShadow = false
    root.add(shell)
  }

  const flow = new THREE.Mesh(
    new THREE.TubeGeometry(curve, along, a.radius, 10, a.closed),
    new THREE.MeshStandardMaterial({
      map: texture,
      color: new THREE.Color('#ffffff'),
      emissive: color,
      emissiveMap: texture,
      emissiveIntensity: a.glow,
      transparent: true,
      roughness: 0.4,
      metalness: 0,
    }),
  )
  flow.castShadow = false
  root.add(flow)

  return {
    root,
    // The only thing time does here. Negative speed runs it the other way,
    // which is a direction and not a rewind: the pattern is the same strip.
    tick: (seconds: number) => {
      texture.offset.x = -offsetAt(seconds, a.speed, a.step)
    },
  }
}
