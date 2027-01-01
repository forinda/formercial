// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import { parseProject, starterProject } from '@/core/project/project'
import { stageAt, stageProblems, type StageState } from './timeline'
import {
  buildTrail,
  buildVector,
  pathBehind,
  STEP,
  velocityAt,
  type TrailSpec,
  type VectorSpec,
} from './overlay'

const block = (actors: unknown[], timeline: unknown[] = []) => {
  const project = parseProject({
    ...starterProject('Overlays'),
    scenes: [
      { id: 's1', kind: 'blocks', caption: '', blocks: [{ type: 'stage3d', actors, timeline }] },
    ],
  })
  const scene = project.scenes[0]!
  if (scene.kind !== 'blocks') throw new Error('not blocks')
  const b = scene.blocks[0]!
  if (b.type !== 'stage3d') throw new Error('not a stage3d block')
  return b
}

/** A ball that moves 4 along x over 2 seconds, then stops. */
const moving = () =>
  block(
    [{ kind: 'sphere', id: 'ball', radius: 0.4, position: [0, 1, 0] }],
    [{ at: 0, actor: 'ball', seconds: 2, ease: 'linear', move: [4, 1, 0] }],
  )

const sampler = (b: ReturnType<typeof moving>) => (t: number) => stageAt(b, t)

const vector = (over: Partial<VectorSpec> = {}): VectorSpec => ({
  from: 'ball',
  quantity: 'velocity',
  scale: 1,
  max: 8,
  color: '#e8eef6',
  width: 0.08,
  lift: 0,
  ...over,
})
const trail = (over: Partial<TrailSpec> = {}): TrailSpec => ({
  from: 'ball',
  seconds: 1,
  points: 5,
  color: '#7fd1b9',
  width: 0.05,
  fade: true,
  ...over,
})

describe('reading the motion off the timeline', () => {
  test('a velocity is what the move says it is', () => {
    // 4 units over 2 seconds, in a straight line.
    const v = velocityAt('ball', 1, sampler(moving()))!
    expect(v[0]).toBeCloseTo(2, 4)
    expect(v[1]).toBeCloseTo(0, 6)
  })

  test('and is read either side of the moment, not behind it', () => {
    // A backwards difference lags by half a frame and the arrow visibly
    // trails the thing it belongs to, which is the whole fault being avoided.
    expect(STEP).toBeLessThanOrEqual(1 / 60)
    const at = sampler(moving())
    const centred = velocityAt('ball', 1, at)!
    const alsoCentred = velocityAt('ball', 1 + STEP, at)!
    expect(centred[0]).toBeCloseTo(alsoCentred[0], 6)
  })

  test('nothing is read from before the scene began', () => {
    const v = velocityAt('ball', 0, sampler(moving()))!
    // Still the move's own speed, not half of it from a sample at -1/120.
    expect(v[0]).toBeCloseTo(2, 4)
  })

  test('after the move has finished, it is standing still', () => {
    const v = velocityAt('ball', 3, sampler(moving()))!
    expect(Math.hypot(...v)).toBeCloseTo(0, 6)
  })

  test('an actor that is not there has no velocity, and does not throw', () => {
    expect(velocityAt('ghost', 1, sampler(moving()))).toBeUndefined()
  })

  test('the same moment gives the same velocity, in any frame order', () => {
    const at = sampler(moving())
    const forwards = [0.2, 1, 1.8].map((t) => velocityAt('ball', t, at)![0])
    const backwards = [1.8, 1, 0.2].map((t) => velocityAt('ball', t, at)![0]).reverse()
    expect(forwards).toEqual(backwards)
  })
})

describe('where it has been', () => {
  test('newest first, back over the seconds asked for', () => {
    const path = pathBehind('ball', 1, { seconds: 1, points: 3 }, sampler(moving()))
    expect(path).toHaveLength(3)
    expect(path[0]![0]).toBeCloseTo(2, 4)
    expect(path[1]![0]).toBeCloseTo(1, 4)
    expect(path[2]![0]).toBeCloseTo(0, 4)
  })

  test('a trail at the start of a scene does not reach behind it', () => {
    const path = pathBehind('ball', 0.1, { seconds: 1, points: 3 }, sampler(moving()))
    for (const p of path) expect(p[0]).toBeGreaterThanOrEqual(0)
  })

  test('an actor that is not there leaves no path at all', () => {
    expect(pathBehind('ghost', 1, { seconds: 1, points: 3 }, sampler(moving()))).toEqual([])
  })
})

describe('what gets drawn', () => {
  test('the arrow sits on the actor and points where it is going', () => {
    const b = moving()
    const { root, watch } = buildVector(vector({ lift: 0.6 }))
    watch(1, sampler(b))
    const shown = root.children[0]!
    expect(root.position.x).toBeCloseTo(2, 4)
    expect(root.position.y).toBeCloseTo(1.6, 4)
    // Unit arrow along +y turned onto the velocity: +x here.
    const tip = new THREE.Vector3(0, 1, 0).applyQuaternion(shown.quaternion)
    expect(tip.x).toBeCloseTo(1, 4)
    expect(shown.scale.x).toBeCloseTo(2, 4)
  })

  test('and is long in proportion, up to the length it is capped at', () => {
    const b = moving()
    const { root, watch } = buildVector(vector({ scale: 10, max: 5 }))
    watch(1, sampler(b))
    expect(root.children[0]!.scale.x).toBeCloseTo(5, 6)
  })

  test('an arrow for an actor standing still is not drawn', () => {
    const { root, watch } = buildVector(vector())
    watch(3, sampler(moving()))
    expect(root.children[0]!.visible).toBe(false)
  })

  test('the trail has its beads where the actor was, and thins behind it', () => {
    const { root, watch } = buildTrail(trail({ points: 3, seconds: 1, width: 0.2 }))
    watch(1, sampler(moving()))
    const beads = root.children[0] as THREE.InstancedMesh
    const place = new THREE.Matrix4()
    const at = new THREE.Vector3()
    const size = new THREE.Vector3()
    const read = (i: number) => {
      beads.getMatrixAt(i, place)
      place.decompose(at, new THREE.Quaternion(), size)
      return { x: at.x, r: size.x }
    }
    expect(read(0).x).toBeCloseTo(2, 4)
    expect(read(2).x).toBeCloseTo(0, 4)
    // Newest is the fattest: a line of equal dots gives no sense of which way
    // the thing went.
    expect(read(0).r).toBeGreaterThan(read(2).r)
    expect(read(0).r).toBeCloseTo(0.2, 6)
  })

  test('nothing is kept between frames: the same time redraws the same trail', () => {
    const b = moving()
    const { root, watch } = buildTrail(trail())
    watch(1.5, sampler(b))
    const beads = root.children[0] as THREE.InstancedMesh
    const first = [...beads.instanceMatrix.array]
    watch(0.2, sampler(b))
    watch(1.5, sampler(b))
    expect([...beads.instanceMatrix.array]).toEqual(first)
  })
})

describe('an overlay pointed at nothing', () => {
  test('is named, rather than quietly drawing nothing', () => {
    const b = block([
      { kind: 'sphere', id: 'ball', radius: 0.4 },
      { kind: 'vector', id: 'v', from: 'ghost' },
      { kind: 'trail', id: 't', from: 'ball' },
    ])
    expect(stageProblems(b)).toEqual(['"v" follows "ghost", which is not an actor'])
  })

  test('and draws nothing rather than throwing, if it is rendered anyway', () => {
    const b = moving()
    const { root, watch } = buildVector(vector({ from: 'ghost' }))
    const empty: (t: number) => StageState = sampler(b)
    watch(1, empty)
    expect(root.children[0]!.visible).toBe(false)
  })
})
