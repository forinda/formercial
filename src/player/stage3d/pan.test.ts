import { describe, expect, test } from 'vitest'
import { parseProject, starterProject, type Project } from '@/core/project/project'
import { resolveTimeline } from '@/core/project/timeline'
import { sceneNeeds } from '../player'
import { aspectOf, halfWidth, panFor, placedSounds, withPlacedSounds } from './pan'

const scene = (over: object = {}, sounds: unknown[] = []) => ({
  id: 's1',
  kind: 'blocks',
  minSeconds: 4,
  caption: '',
  sounds,
  blocks: [
    {
      type: 'stage3d',
      camera: { view: 'perspective', position: [0, 4, 14], target: [0, 1, 0], fov: 40 },
      actors: [
        { kind: 'box', id: 'left', size: [1, 1, 1], position: [-5, 0.5, 0] },
        { kind: 'box', id: 'right', size: [1, 1, 1], position: [5, 0.5, 0] },
        { kind: 'box', id: 'middle', size: [1, 1, 1], position: [0, 0.5, 0] },
      ],
      timeline: [{ at: 0, seconds: 2, actor: 'middle', move: [6, 0.5, 0] }],
      ...over,
    },
  ],
})

const project = (s: object): Project => parseProject({ ...starterProject('P'), scenes: [s] })
const stage = (p: Project) => {
  const first = p.scenes[0]!
  if (first.kind !== 'blocks') throw new Error('blocks')
  const b = first.blocks[0]!
  if (b.type !== 'stage3d') throw new Error('stage3d')
  return b
}

describe('where a sound sits', () => {
  const wide = aspectOf('16:9')

  test('left of the camera is left, right is right, and the middle is the middle', () => {
    const b = stage(project(scene()))
    expect(panFor(b, 'left', 0, 'perspective', wide)).toBeLessThan(-0.2)
    expect(panFor(b, 'right', 0, 'perspective', wide)).toBeGreaterThan(0.2)
    expect(panFor(b, 'middle', 0, 'perspective', wide)).toBeCloseTo(0)
  })

  test('and it follows the actor as it moves', () => {
    const b = stage(project(scene()))
    const start = panFor(b, 'middle', 0, 'perspective', wide)!
    const end = panFor(b, 'middle', 2, 'perspective', wide)!
    expect(end).toBeGreaterThan(start)
  })

  test('never past the edge of the picture, however far out the actor is', () => {
    const b = stage(
      project(
        scene({
          actors: [{ kind: 'box', id: 'far', size: [1, 1, 1], position: [900, 0.5, 0] }],
          timeline: [],
        }),
      ),
    )
    expect(panFor(b, 'far', 0, 'perspective', wide)).toBe(1)
  })

  test('a name nobody used places nothing', () => {
    const b = stage(project(scene()))
    expect(panFor(b, 'ghost', 0, 'perspective', wide)).toBeUndefined()
  })

  test('measured along the camera, not along world x', () => {
    // A camera looking down the x axis: an actor further along x is nearer,
    // not further right, so it stays in the middle.
    const b = stage(
      project(
        scene({
          camera: { view: 'perspective', position: [14, 2, 0], target: [0, 1, 0], fov: 40 },
        }),
      ),
    )
    expect(panFor(b, 'right', 0, 'perspective', wide)).toBeCloseTo(0, 1)
    expect(Math.abs(panFor(b, 'left', 0, 'perspective', wide)!)).toBeLessThan(0.2)
  })

  test('a tall frame is narrower, so the same actor sits further out', () => {
    const b = stage(project(scene()))
    const onWide = panFor(b, 'left', 0, 'perspective', wide)!
    const onTall = panFor(b, 'left', 0, 'perspective', aspectOf('9:16'))!
    expect(Math.abs(onTall)).toBeGreaterThan(Math.abs(onWide))
  })

  test('an isometric camera is as wide as its size says, not as far as it stands', () => {
    const camera = {
      position: [20, 20, 20] as [number, number, number],
      target: [0, 0, 0] as [number, number, number],
      size: 10,
      fov: 30,
    }
    expect(halfWidth(camera, 'isometric', 16 / 9)).toBeCloseTo((10 * 16) / 9 / 2)
    // A perspective camera widens with distance; an isometric one does not.
    expect(halfWidth(camera, 'perspective', 16 / 9)).toBeGreaterThan(
      halfWidth(camera, 'isometric', 16 / 9),
    )
  })
})

describe('a sound that follows an actor', () => {
  const hit = (over: object = {}) => ({
    file: 'media/whoosh.mp3',
    at: 0,
    volume: 1,
    pan: 0,
    ...over,
  })

  test('is placed where the actor is, and the others keep what they were given', () => {
    const p = project(scene({}, [hit({ from: 'left' }), hit({ pan: 0.75 })]))
    const first = p.scenes[0]!
    if (first.kind !== 'blocks') throw new Error('blocks')
    const placed = placedSounds(first, '16:9')
    expect(placed[0]!.pan).toBeLessThan(-0.2)
    expect(placed[1]!.pan).toBe(0.75)
  })

  test('and keeps its own pan when there is no actor of that name', () => {
    const p = project(scene({}, [hit({ from: 'ghost', pan: -0.5 })]))
    const first = p.scenes[0]!
    if (first.kind !== 'blocks') throw new Error('blocks')
    expect(placedSounds(first, '16:9')[0]!.pan).toBe(-0.5)
  })

  test('a scene with no 3D stage is left exactly as it was', () => {
    const p = parseProject({
      ...starterProject('P'),
      scenes: [
        {
          id: 's1',
          kind: 'blocks',
          caption: '',
          sounds: [hit({ from: 'left', pan: 0.25 })],
          blocks: [{ type: 'text', text: 'No stage here' }],
        },
      ],
    })
    const first = p.scenes[0]!
    if (first.kind !== 'blocks') throw new Error('blocks')
    expect(placedSounds(first, '16:9')[0]!.pan).toBe(0.25)
  })

  test('the placement reaches the timeline the renderer is handed', () => {
    const p = project(scene({}, [hit({ from: 'right' })]))
    const timeline = withPlacedSounds(p, resolveTimeline(p, {}, sceneNeeds, '16:9'), '16:9')
    expect(timeline.scenes[0]!.sounds![0]!.pan).toBeGreaterThan(0.2)
  })
})
