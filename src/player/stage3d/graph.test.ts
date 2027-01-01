// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import {
  arrivalsPerSecond,
  buildGraph,
  layout,
  pulseAt,
  type GraphEdge,
  type GraphNode,
  type GraphSpec,
} from './graph'

const node = (id: string, over: Partial<GraphNode> = {}): GraphNode => ({ id, size: 0.5, ...over })
const edge = (from: string, to: string, carry = false): GraphEdge => ({ from, to, carry })

const spec = (over: Partial<GraphSpec> = {}): GraphSpec => ({
  nodes: ['a', 'b', 'c', 'd'].map((id) => node(id)),
  edges: [edge('a', 'b', true), edge('b', 'c'), edge('c', 'd')],
  spread: 6,
  node: '#7fd1b9',
  edge: '#45607a',
  traffic: '#e8eef6',
  speed: 1.4,
  step: 1.2,
  pulse: 1,
  ...over,
})

const gap = (p: Map<string, [number, number]>, x: string, y: string) =>
  Math.hypot(p.get(x)![0] - p.get(y)![0], p.get(x)![1] - p.get(y)![1])

describe('where the layout puts things', () => {
  test('the same graph lands in the same places, every time', () => {
    // The whole reason it can run once and never again: nothing in it comes
    // from a clock or from Math.random, so two machines agree.
    const s = spec()
    const once = layout(s.nodes, s.edges, s.spread)
    const again = layout(s.nodes, s.edges, s.spread)
    expect([...again]).toEqual([...once])
  })

  test('nodes that are joined end up nearer than nodes that are not', () => {
    const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => node(id))
    // Two triangles that touch nowhere: each should gather.
    const edges = [
      edge('a', 'b'),
      edge('b', 'c'),
      edge('c', 'a'),
      edge('d', 'e'),
      edge('e', 'f'),
      edge('f', 'd'),
    ]
    const p = layout(nodes, edges, 8)
    const within = Math.max(gap(p, 'a', 'b'), gap(p, 'b', 'c'), gap(p, 'd', 'e'))
    const across = Math.min(gap(p, 'a', 'd'), gap(p, 'b', 'e'), gap(p, 'c', 'f'))
    expect(within).toBeLessThan(across)
  })

  test('nothing lands on top of anything else', () => {
    const nodes = Array.from({ length: 12 }, (_, i) => node(`n${i}`))
    const p = layout(nodes, [], 6)
    for (const x of nodes)
      for (const y of nodes) if (x !== y) expect(gap(p, x.id, y.id)).toBeGreaterThan(0.5)
  })

  test('a pinned node stays exactly where it was pinned', () => {
    const nodes = [node('a', { at: [3, -4] }), node('b'), node('c')]
    const p = layout(nodes, [edge('a', 'b'), edge('a', 'c')], 6)
    expect(p.get('a')).toEqual([3, -4])
    expect(p.get('b')).not.toEqual([3, -4])
  })

  test('an edge naming a node that is not there is ignored, not a crash', () => {
    const p = layout([node('a'), node('b')], [edge('a', 'ghost')], 6)
    expect(p.size).toBe(2)
    expect(Number.isFinite(p.get('a')![0])).toBe(true)
  })
})

describe('traffic and the nodes it reaches', () => {
  test('arrivals come at the rate the speed and the spacing set', () => {
    expect(arrivalsPerSecond(2.4, 1.2)).toBeCloseTo(2, 10)
    // Backwards is a direction, not half as much traffic.
    expect(arrivalsPerSecond(-2.4, 1.2)).toBeCloseTo(2, 10)
  })

  test('a node flashes as a packet lands and is dark the rest of the time', () => {
    const peak = pulseAt(0, 1, 1, 0)
    const between = pulseAt(0.5, 1, 1, 0)
    expect(peak).toBeCloseTo(2, 6)
    expect(between).toBeLessThan(1.05)
    // A node that glows half the time reads as lit, not as hit.
    expect(pulseAt(0.25, 1, 1, 0)).toBeLessThan(1.25)
  })

  test('and holds still when nobody asked for a pulse', () => {
    for (const t of [0, 0.3, 9]) expect(pulseAt(t, 2, 0, 0)).toBe(1)
  })

  test('the same moment gives the same brightness, whenever it is asked for', () => {
    const forwards = [0.2, 1.7, 4].map((t) => pulseAt(t, 1.5, 1, 0.3))
    const backwards = [4, 1.7, 0.2].map((t) => pulseAt(t, 1.5, 1, 0.3)).reverse()
    expect(forwards).toEqual(backwards)
  })
})

describe('what gets built', () => {
  test('a mesh and a nameplate for every node, and every edge it can draw', () => {
    const { root } = buildGraph(spec())
    // Four nodes with their names, three edges, and the one carrying edge
    // draws twice: the line and the traffic on it.
    expect(root.children).toHaveLength(4 * 2 + 3 + 1)
  })

  test('a nameplate lies flat beside its node, and grows with it', () => {
    // Flat on the ground and not turned to face the camera: these graphs are
    // shot from above, and a label that turns to face a moving camera is one
    // that depends on where the camera is this frame.
    const { root } = buildGraph(spec({ nodes: [node('a', { size: 2 }), node('b', { size: 0.5 })] }))
    const plates = root.children.filter(
      (c) => (c as THREE.Mesh).geometry instanceof THREE.PlaneGeometry,
    ) as THREE.Mesh<THREE.PlaneGeometry>[]
    expect(plates).toHaveLength(2)
    for (const plate of plates) expect(plate.rotation.x).toBeCloseTo(-Math.PI / 2, 6)
    expect(plates[0]!.geometry.parameters.width).toBeGreaterThan(
      plates[1]!.geometry.parameters.width,
    )
  })

  test('an edge to a node that does not exist is left out', () => {
    const { root } = buildGraph(spec({ edges: [edge('a', 'nowhere')] }))
    expect(root.children).toHaveLength(4 * 2)
  })

  test('nothing moves: the clock only changes brightness and where the pattern sits', () => {
    const { root, tick } = buildGraph(spec())
    const sphere = root.children.find((c) => (c as THREE.Mesh).geometry?.type === 'SphereGeometry')!
    const before = sphere.position.clone()
    tick(2.5)
    expect(sphere.position.equals(before)).toBe(true)
    const material = (sphere as THREE.Mesh).material as THREE.MeshStandardMaterial
    const lit = material.emissiveIntensity
    tick(9)
    tick(2.5)
    expect(material.emissiveIntensity).toBe(lit)
  })

  test('a node may take a colour of its own', () => {
    const { root } = buildGraph(spec({ nodes: [node('a', { color: '#ff0000' }), node('b')] }))
    const first = root.children[0] as THREE.Mesh
    expect((first.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('ff0000')
  })
})
