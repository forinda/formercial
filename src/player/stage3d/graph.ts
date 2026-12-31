// A graph laid out on the ground: nodes, edges, and traffic along the edges.
//
// The placement is worked out rather than authored, because hand-placing a
// dozen nodes is an afternoon that starts again the moment one is added. It is
// worked out once, when the scene is built, and never again: the drawing order
// of frames is not fixed here, so anything that changed with each frame would
// make the same second look different in two renders of the same project.
import * as THREE from 'three'
import { offsetAt, repeatsAlong, strip, STRIP } from './flow'
import { textTexture } from './text'

export interface GraphNode {
  id: string
  label?: string
  at?: [number, number]
  size: number
  color?: string
}
export interface GraphEdge {
  from: string
  to: string
  carry: boolean
}
export interface GraphSpec {
  nodes: GraphNode[]
  edges: GraphEdge[]
  spread: number
  node: string
  edge: string
  traffic: string
  speed: number
  step: number
  pulse: number
}

/** A number generator with no state outside itself, so a layout is repeatable. */
const noise = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43_758.5453
  return x - Math.floor(x)
}

const ROUNDS = 180

/**
 * Where each node goes, on the ground plane.
 *
 * A spring layout: every pair pushes apart, every edge pulls together, and the
 * step shrinks over a fixed number of rounds. Fixed rounds and a start taken
 * from each node's position in the list, not from a clock or `Math.random`, so
 * the same graph lands in the same places on every machine — which is what
 * lets this run at build time and never again.
 *
 * It is not trying to be a good force-directed layout. It is trying to be a
 * readable one that nobody has to tune: a dozen services in a ring with their
 * neighbours near them beats a dozen services in a row.
 */
export function layout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  spread: number,
): Map<string, [number, number]> {
  const n = nodes.length
  const place = new Map<string, [number, number]>()
  // Start on a circle rather than at random: a graph with no edges at all then
  // stays a ring instead of drifting into a clump the pushing has to undo.
  const positions = nodes.map((node, i): [number, number] => {
    if (node.at) return [...node.at]
    const angle = (i / n) * Math.PI * 2
    const wobble = 0.85 + noise(i) * 0.3
    return [Math.cos(angle) * spread * wobble, Math.sin(angle) * spread * wobble]
  })
  const pinned = nodes.map((node) => node.at !== undefined)
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const links = edges
    .map((e) => [index.get(e.from), index.get(e.to)] as const)
    .filter(
      (pair): pair is readonly [number, number] => pair[0] !== undefined && pair[1] !== undefined,
    )

  const ideal = spread / Math.max(1, Math.sqrt(n))
  for (let round = 0; round < ROUNDS; round++) {
    const heat = (1 - round / ROUNDS) * ideal
    const push = positions.map((): [number, number] => [0, 0])
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        let dx = positions[i]![0] - positions[j]![0]
        let dz = positions[i]![1] - positions[j]![1]
        let d = Math.hypot(dx, dz)
        if (d < 1e-4) {
          // Two nodes exactly on top of each other have no direction to part
          // in; give them one from their place in the list, not from a clock.
          dx = noise(i * 7 + j) - 0.5
          dz = noise(j * 13 + i) - 0.5
          d = Math.hypot(dx, dz) || 1
        }
        const force = (ideal * ideal) / d
        push[i]![0] += (dx / d) * force
        push[i]![1] += (dz / d) * force
        push[j]![0] -= (dx / d) * force
        push[j]![1] -= (dz / d) * force
      }
    for (const [i, j] of links) {
      const dx = positions[i]![0] - positions[j]![0]
      const dz = positions[i]![1] - positions[j]![1]
      const d = Math.hypot(dx, dz) || 1e-4
      const force = (d * d) / ideal
      push[i]![0] -= (dx / d) * force
      push[i]![1] -= (dz / d) * force
      push[j]![0] += (dx / d) * force
      push[j]![1] += (dz / d) * force
    }
    for (let i = 0; i < n; i++) {
      if (pinned[i]) continue
      const [fx, fz] = push[i]!
      const f = Math.hypot(fx, fz) || 1e-4
      positions[i]![0] += (fx / f) * Math.min(f, heat)
      positions[i]![1] += (fz / f) * Math.min(f, heat)
    }
  }
  // Centred on the actor's own origin, so placing the actor places the graph.
  // Without this the middle of the graph lands wherever the spring run left
  // it, and `position` on the actor moves something that is already off to one
  // side. Pinned nodes are asked for in world units, so they hold the frame:
  // if any node is pinned, nothing is shifted.
  const free = nodes.filter((node) => !node.at)
  const shift: [number, number] =
    free.length === nodes.length
      ? [
          positions.reduce((sum, p) => sum + p[0], 0) / n,
          positions.reduce((sum, p) => sum + p[1], 0) / n,
        ]
      : [0, 0]
  nodes.forEach((node, i) =>
    place.set(node.id, [positions[i]![0] - shift[0], positions[i]![1] - shift[1]]),
  )
  return place
}

/** How often traffic arrives at the far end of an edge, in hertz. */
export const arrivalsPerSecond = (speed: number, step: number) => Math.abs(speed) / step

/**
 * A node's brightness at a moment: steady, with a flash as each packet lands.
 *
 * A function of the time and nothing else, so it is the same in any frame
 * order. The flash is short and the decay is sharp, because a node that glows
 * half the time reads as lit rather than as hit.
 */
export function pulseAt(seconds: number, rate: number, pulse: number, offset: number): number {
  if (pulse <= 0 || rate <= 0) return 1
  const phase = seconds * rate + offset
  const since = phase - Math.floor(phase)
  return 1 + pulse * (1 - since) ** 6
}

/**
 * A node's name, lying on the ground beside it.
 *
 * Flat and not turned to face the camera: these graphs are shot from above,
 * and a label that turns to face a moving camera is a label that depends on
 * where the camera is this frame.
 */
function nameplate(text: string, width: number, font: string, color: string): THREE.Mesh {
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width / 4),
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      map: textTexture(512, 128, (c) => {
        c.fillStyle = color
        c.font = `600 76px "${font}", sans-serif`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(text, 256, 70, 480)
      }),
    }),
  )
  plate.rotation.x = -Math.PI / 2
  return plate
}

export function buildGraph(
  a: GraphSpec,
  font = 'sans-serif',
  ink = '#e8eef6',
): {
  root: THREE.Object3D
  tick(seconds: number): void
} {
  const root = new THREE.Group()
  const place = layout(a.nodes, a.edges, a.spread)
  const nodeColor = new THREE.Color(a.node)
  const lit: { material: THREE.MeshStandardMaterial; offset: number }[] = []

  for (const [i, node] of a.nodes.entries()) {
    const [x, z] = place.get(node.id)!
    const material = new THREE.MeshStandardMaterial({
      color: node.color ? new THREE.Color(node.color) : nodeColor,
      emissive: node.color ? new THREE.Color(node.color) : nodeColor,
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.05,
    })
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(node.size, 24, 16), material)
    mesh.position.set(x, node.size, z)
    mesh.castShadow = true
    root.add(mesh)

    const name = node.label ?? node.id
    const plateWidth = Math.max(2.2, node.size * 4)
    const plate = nameplate(name, plateWidth, font, ink)
    plate.position.set(x, 0.02, z + node.size + plateWidth / 8)
    root.add(plate)
    // Each node flashes on its own beat: traffic that all lands at once reads
    // as a strobe rather than as packets arriving.
    lit.push({ material, offset: (i * 0.37) % 1 })
  }

  const carrying: THREE.Texture[] = []
  for (const edge of a.edges) {
    const from = place.get(edge.from)
    const to = place.get(edge.to)
    if (!from || !to) continue
    const sizeOf = (id: string) => a.nodes.find((n) => n.id === id)?.size ?? 0.5
    const a3 = new THREE.Vector3(from[0], sizeOf(edge.from), from[1])
    const b3 = new THREE.Vector3(to[0], sizeOf(edge.to), to[1])
    const length = a3.distanceTo(b3)
    if (length < 1e-4) continue
    // A slight lift in the middle, so two edges between the same pair of nodes
    // do not lie on top of each other and a long edge reads as a connection
    // rather than as a floor seam.
    const middle = a3.clone().lerp(b3, 0.5)
    middle.y += Math.min(1.2, length * 0.08)
    const curve = new THREE.CatmullRomCurve3([a3, middle, b3])
    const radius = 0.06

    if (edge.carry) {
      const color = new THREE.Color(a.traffic)
      const texture = new THREE.DataTexture(strip('dash', color), STRIP, 1, THREE.RGBAFormat)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.ClampToEdgeWrapping
      texture.repeat.set(repeatsAlong(length, a.step), 1)
      texture.needsUpdate = true
      carrying.push(texture)
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 36, radius * 1.6, 8, false),
        new THREE.MeshStandardMaterial({
          map: texture,
          color: new THREE.Color('#ffffff'),
          emissive: color,
          emissiveMap: texture,
          emissiveIntensity: 1.4,
          transparent: true,
          roughness: 0.4,
        }),
      )
      root.add(mesh)
    }

    root.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, radius, 6, false),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(a.edge), roughness: 0.7 }),
      ),
    )
  }

  const rate = arrivalsPerSecond(a.speed, a.step)
  return {
    root,
    tick(seconds: number) {
      for (const texture of carrying) texture.offset.x = -offsetAt(seconds, a.speed, a.step)
      for (const { material, offset } of lit)
        material.emissiveIntensity = 0.25 * pulseAt(seconds, rate, a.pulse, offset)
    },
  }
}
