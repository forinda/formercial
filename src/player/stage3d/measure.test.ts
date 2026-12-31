// @vitest-environment happy-dom
import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import { parseProject, starterProject } from '@/core/project/project'
import { angleBetween, buildAngle, buildAxes, buildMeasure, spanBetween } from './measure'
import { buildPlot, curveTo, readQuantity, topOf, type PlotSpec } from './plot'
import { stageAt, stageProblems } from './timeline'

const block = (actors: unknown[], timeline: unknown[] = []) => {
  const project = parseProject({
    ...starterProject('Measures'),
    scenes: [
      {
        id: 's1',
        kind: 'blocks',
        caption: '',
        blocks: [{ type: 'stage3d', actors, timeline }],
      },
    ],
  })
  const scene = project.scenes[0]!
  if (scene.kind !== 'blocks') throw new Error('not a blocks scene')
  const b = scene.blocks[0]!
  if (b.type !== 'stage3d') throw new Error('not a stage3d block')
  return b
}

/** Two boxes three apart on x, the first walking away over two seconds. */
const walking = () =>
  block(
    [
      { kind: 'box', id: 'a', size: [1, 1, 1], position: [0, 0.5, 0] },
      { kind: 'box', id: 'b', size: [1, 1, 1], position: [3, 0.5, 0] },
    ],
    [{ at: 0, seconds: 2, actor: 'a', move: [-3, 0.5, 0] }],
  )

const at = (b: ReturnType<typeof block>) => (t: number) => stageAt(b, t)

describe('a dimension line', () => {
  test('measures the gap as it is at that moment, not as it was authored', () => {
    const b = walking()
    expect(spanBetween('a', 'b', 0, at(b))!.distance).toBeCloseTo(3)
    expect(spanBetween('a', 'b', 2, at(b))!.distance).toBeCloseTo(6)
  })

  test('and the same moment always measures the same, in any order', () => {
    const b = walking()
    const late = spanBetween('a', 'b', 1.3, at(b))!.distance
    const again = spanBetween('a', 'b', 1.3, at(b))!.distance
    expect(again).toBe(late)
  })

  test('nothing to measure when one end is not in the scene', () => {
    const b = walking()
    expect(spanBetween('a', 'ghost', 0, at(b))).toBeUndefined()
  })

  test('the line runs from one actor to the other', () => {
    const b = walking()
    const built = buildMeasure({
      from: 'a',
      to: 'b',
      unit: 'm',
      digits: 1,
      lift: 0,
      color: '#fff',
      width: 0.04,
      label: true,
    })
    built.watch(0, at(b))
    const shaft = built.root.children[0]!
    expect(shaft.position.x).toBeCloseTo(0)
    // Scaled to the distance, which is three at the start.
    expect(shaft.scale.y).toBeCloseTo(3)
    built.watch(2, at(b))
    expect(shaft.scale.y).toBeCloseTo(6)
  })

  test('and goes away when there is nothing to measure', () => {
    const b = walking()
    const built = buildMeasure({
      from: 'a',
      to: 'ghost',
      unit: '',
      digits: 1,
      lift: 0,
      color: '#fff',
      width: 0.04,
      label: false,
    })
    built.watch(0, at(b))
    expect(built.root.visible).toBe(false)
  })
})

describe('an angle', () => {
  const corner = () =>
    block([
      { kind: 'box', id: 'o', size: [1, 1, 1], position: [0, 0, 0] },
      { kind: 'box', id: 'east', size: [1, 1, 1], position: [4, 0, 0] },
      { kind: 'box', id: 'up', size: [1, 1, 1], position: [0, 4, 0] },
    ])

  test('a right angle reads as ninety degrees', () => {
    const b = corner()
    expect(angleBetween({ at: 'o', from: 'east', to: 'up' }, 0, at(b))!.degrees).toBeCloseTo(90)
  })

  test('two actors in the same place have no angle between them', () => {
    // Rather than a NaN that spreads through the rest of the frame.
    const b = block([
      { kind: 'box', id: 'o', size: [1, 1, 1], position: [0, 0, 0] },
      { kind: 'box', id: 'same', size: [1, 1, 1], position: [0, 0, 0] },
      { kind: 'box', id: 'east', size: [1, 1, 1], position: [4, 0, 0] },
    ])
    expect(angleBetween({ at: 'o', from: 'same', to: 'east' }, 0, at(b))).toBeUndefined()
  })

  test('the arc is beads at the given radius from the corner', () => {
    const b = corner()
    const built = buildAngle({
      at: 'o',
      from: 'east',
      to: 'up',
      radius: 2,
      color: '#f2a33a',
      width: 0.04,
      label: false,
    })
    built.watch(0, at(b))
    expect(built.root.visible).toBe(true)
    const beads = built.root.children[0] as THREE.InstancedMesh
    expect(beads.count).toBeGreaterThan(8)
  })
})

describe('the axes', () => {
  test('three arms, their letters, a grid and a tick per unit', () => {
    const built = buildAxes({ size: 3, grid: 1, ticks: true, color: '#8aa0b8' })
    // Grid, then per axis: the arm, its letter, and its marks in one mesh.
    expect(built.root.children).toHaveLength(1 + 3 * 3)
    const ticks = built.root.children.filter((c) => (c as THREE.InstancedMesh).isInstancedMesh)
    expect(ticks).toHaveLength(3)
    expect((ticks[0] as THREE.InstancedMesh).count).toBe(3)
  })

  test('and no grid when the scene asked for none', () => {
    const built = buildAxes({ size: 2, grid: 0, ticks: false, color: '#8aa0b8' })
    expect(built.root.children).toHaveLength(3 * 2)
  })
})

describe('a plot beside the motion', () => {
  const spec = (over: Partial<PlotSpec> = {}): PlotSpec => ({
    from: 'a',
    quantity: 'height',
    size: [4, 2.6],
    seconds: 2,
    points: 9,
    color: '#7fd1b9',
    label: '',
    ...over,
  })

  const rising = () =>
    block(
      [{ kind: 'box', id: 'a', size: [1, 1, 1], position: [0, 0, 0] }],
      [{ at: 0, seconds: 2, actor: 'a', move: [0, 4, 0] }],
    )

  test('reads the quantity off the timeline', () => {
    const b = rising()
    expect(readQuantity({ from: 'a', quantity: 'height' }, 2, at(b))).toBeCloseTo(4)
    expect(readQuantity({ from: 'a', quantity: 'speed' }, 1, at(b))).toBeGreaterThan(0)
  })

  test('the curve reaches only as far as the moment being drawn', () => {
    const b = rising()
    const half = curveTo(spec(), 1, at(b))
    const whole = curveTo(spec(), 2, at(b))
    expect(half.length).toBeLessThan(whole.length)
    expect(whole).toHaveLength(9)
    // And it is the same curve however many times it is asked for.
    expect(curveTo(spec(), 1, at(b))).toEqual(half)
  })

  test('never more readings than points, even for a span too small to step along', () => {
    // A step that rounds to nothing would be a loop that never ends and a
    // list that never stops growing — and the stage budget cannot save a tab
    // from a loop still inside its first frame. The schema keeps `seconds`
    // above a twentieth, and the sampler counts rather than walks.
    const b = rising()
    expect(curveTo(spec({ seconds: 5e-324, points: 16 }), 2, at(b)).length).toBeLessThanOrEqual(16)
  })

  test('nothing to draw before the scene starts', () => {
    const b = rising()
    expect(curveTo(spec(), 0, at(b))).toEqual([])
  })

  test('the scale is what the scene fixed, or a round number above the curve', () => {
    expect(topOf(spec({ top: 10 }), [1, 2, 3])).toBe(10)
    expect(topOf(spec(), [1, 2, 3.4])).toBeGreaterThanOrEqual(3.4)
    // In steps, so a still curve does not breathe: the same top either side
    // of a small change.
    expect(topOf(spec(), [3.1])).toBe(topOf(spec(), [3.2]))
  })

  test('an empty curve still has a scale, rather than dividing by zero', () => {
    expect(topOf(spec(), [])).toBeGreaterThan(0)
  })

  test('the board is the size the scene asked for', () => {
    const b = rising()
    const built = buildPlot(spec({ size: [6, 3] }))
    built.watch(1, at(b))
    const board = built.root.children[0] as THREE.Mesh<THREE.PlaneGeometry>
    expect(board.geometry.parameters.width).toBe(6)
    expect(board.geometry.parameters.height).toBe(3)
  })
})

describe('an overlay that follows a name nobody used', () => {
  test('is named in the problems the scene reports, both ends of it', () => {
    const b = block([
      { kind: 'box', id: 'a', size: [1, 1, 1] },
      { kind: 'measure', id: 'm', from: 'a', to: 'ghost' },
    ])
    expect(stageProblems(b).join(' ')).toContain('"ghost"')
  })

  test('and so is the corner of an angle', () => {
    const b = block([
      { kind: 'box', id: 'a', size: [1, 1, 1] },
      { kind: 'box', id: 'c', size: [1, 1, 1] },
      { kind: 'angle', id: 'g', at: 'nowhere', from: 'a', to: 'c' },
    ])
    expect(stageProblems(b).join(' ')).toContain('"nowhere"')
  })
})
