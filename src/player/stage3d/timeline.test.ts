import { describe, expect, test } from 'vitest'
import { parseProject, Stage3dCameraFieldSchema } from '@/core/project/project'
import {
  bokehAt,
  cameraOf,
  clipProblem,
  stage3dLength,
  stageAt,
  stageProblems,
  WALK_STRIDE,
  withContinuedCameras,
  type Stage3d,
} from './timeline'

/** A block through the real schema, so its defaults are the ones a project gets. */
function block(actors: unknown[], timeline: unknown[] = [], camera: unknown = {}) {
  const project = parseProject({
    version: 1,
    name: 'x',
    formats: ['16:9'],
    voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
    theme: {
      colors: {
        bg: '#000',
        panel: '#000',
        line: '#000',
        fg: '#fff',
        muted: '#fff',
        accent: '#fff',
        good: '#fff',
        bad: '#fff',
      },
      fonts: { display: 'A', body: 'B', mono: 'C' },
    },
    scenes: [
      {
        id: 's',
        kind: 'blocks',
        caption: '',
        blocks: [{ type: 'stage3d', actors, timeline, camera }],
      },
    ],
  })
  const scene = project.scenes[0]
  if (scene.kind !== 'blocks') throw new Error('not blocks')
  return scene.blocks[0] as Stage3d
}

const person = { kind: 'person', id: 'a', position: [0, 0, 0] }

describe('stage3d timeline', () => {
  test('a move reaches its end, and stops there', () => {
    const b = block([person], [{ at: 1, actor: 'a', seconds: 2, ease: 'linear', move: [4, 0, 0] }])
    expect(stageAt(b, 0.5).actors.get('a')!.position).toEqual([0, 0, 0])
    expect(stageAt(b, 2).actors.get('a')!.position).toEqual([2, 0, 0])
    expect(stageAt(b, 9).actors.get('a')!.position).toEqual([4, 0, 0])
  })

  test('moves follow on from each other', () => {
    const b = block(
      [person],
      [
        { at: 0, actor: 'a', seconds: 1, ease: 'linear', move: [2, 0, 0] },
        { at: 1, actor: 'a', seconds: 1, ease: 'linear', move: [2, 0, 3] },
      ],
    )
    expect(stageAt(b, 1.5).actors.get('a')!.position).toEqual([2, 0, 1.5])
    expect(stageAt(b, 2).actors.get('a')!.travelled).toBe(5)
  })

  test('the same moment gives the same state, whatever came before', () => {
    const b = block([person], [{ at: 0, actor: 'a', seconds: 3, move: [3, 0, 3] }])
    const direct = stageAt(b, 2.2)
    stageAt(b, 2.9)
    stageAt(b, 0.1)
    expect(stageAt(b, 2.2)).toEqual(direct)
  })

  test('order in the list does not matter, only `at`', () => {
    const first = { at: 0, actor: 'a', seconds: 1, ease: 'linear', move: [1, 0, 0] }
    const second = { at: 1, actor: 'a', seconds: 1, ease: 'linear', move: [1, 0, 1] }
    const forward = stageAt(block([person], [first, second]), 1.5)
    expect(stageAt(block([person], [second, first]), 1.5)).toEqual(forward)
  })

  test('a person faces the way they walk, and the feet keep pace', () => {
    const b = block(
      [{ ...person, scale: 2 }],
      [{ at: 0, actor: 'a', seconds: 2, ease: 'linear', move: [8, 0, 0] }],
    )
    const s = stageAt(b, 1).actors.get('a')!
    expect(s.rotate).toBeCloseTo(Math.PI / 2)
    expect(s.clip!.name).toBe('walk')
    // 4 units a second, for a stride of 3.44 at this scale.
    expect(s.clip!.time).toBeCloseTo(4 / (WALK_STRIDE * 2))
  })

  test('a person stands again when the walk ends, blending between the two', () => {
    const b = block([person], [{ at: 0, actor: 'a', seconds: 1, move: [1, 0, 0] }])
    const justAfter = stageAt(b, 1.1).actors.get('a')!.clip!
    expect(justAfter.name).toBe('stand')
    expect(justAfter.from!.name).toBe('walk')
    expect(justAfter.blend).toBeCloseTo(0.4)
    expect(stageAt(b, 3).actors.get('a')!.clip!.blend).toBe(1)
  })

  test('a clip with no seconds keeps playing, at the speed asked for', () => {
    const b = block([person], [{ at: 1, actor: 'a', clip: 'dance', speed: 0.5 }])
    const s = stageAt(b, 5).actors.get('a')!.clip!
    expect(s.name).toBe('dance')
    expect(s.time).toBe(2)
  })

  test('turning takes the short way round', () => {
    const b = block(
      [{ ...person, rotate: 170 }],
      [{ at: 0, actor: 'a', seconds: 1, ease: 'linear', rotate: -170 }],
    )
    expect(stageAt(b, 0.5).actors.get('a')!.rotate).toBeCloseTo(Math.PI)
  })

  test('things show, hide, open and scale over time', () => {
    const b = block(
      [{ kind: 'building', id: 'bank', hidden: true }],
      [
        { at: 1, actor: 'bank', show: true },
        { at: 2, actor: 'bank', seconds: 2, ease: 'linear', open: 1 },
        { at: 4, actor: 'bank', show: false },
      ],
    )
    expect(stageAt(b, 0).actors.get('bank')!.visible).toBe(false)
    expect(stageAt(b, 1).actors.get('bank')!.visible).toBe(true)
    expect(stageAt(b, 3).actors.get('bank')!.open).toBe(0.5)
    expect(stageAt(b, 4).actors.get('bank')!.visible).toBe(false)
  })

  test('the camera moves, retargets and zooms', () => {
    const b = block(
      [],
      [
        {
          at: 0,
          actor: 'camera',
          seconds: 2,
          ease: 'linear',
          move: [0, 0, 10],
          target: [1, 1, 1],
          size: 5,
        },
      ],
      {
        position: [0, 0, 20],
        target: [0, 0, 0],
        size: 15,
      },
    )
    const c = stageAt(b, 1).camera
    expect(c.position).toEqual([0, 0, 15])
    expect(c.target).toEqual([0.5, 0.5, 0.5])
    expect(c.size).toBe(10)
  })

  test('a block lasts until its last action ends', () => {
    expect(
      stage3dLength(
        block(
          [person],
          [
            { at: 1, actor: 'a', seconds: 2, move: [1, 0, 0] },
            { at: 2, actor: 'a', clip: 'dance' },
          ],
        ),
      ),
    ).toBe(3)
    expect(stage3dLength(block([person]))).toBe(0)
  })

  test('names a timeline action for an actor that does not exist', () => {
    expect(stageProblems(block([person], [{ at: 0, actor: 'ghost', show: true }]))).toEqual([
      'no actor called "ghost"',
    ])
    expect(stageProblems(block([person, person]))).toEqual(['two actors are called "a"'])
    expect(stageProblems(block([person], [{ at: 0, actor: 'camera', size: 3 }]))).toEqual([])
  })

  test('a model must be a .glb inside media/', () => {
    expect(() => block([{ kind: 'model', id: 'm', path: 'media/car.glb' }])).not.toThrow()
    expect(() => block([{ kind: 'model', id: 'm', path: '../secret.glb' }])).toThrow()
    expect(() => block([{ kind: 'model', id: 'm', path: 'media/../../secret.glb' }])).toThrow()
    expect(() => block([{ kind: 'model', id: 'm', path: 'media/car.exe' }])).toThrow()
  })

  test('limits what a shared project can ask for', () => {
    expect(() => block([{ kind: 'road', id: 'r', length: 1e9 }])).toThrow()
    expect(() => block([{ kind: 'road', id: 'r', length: 1000 }])).not.toThrow()
    const box = (i: number) => ({ kind: 'box', id: `b${i}`, size: [1, 1, 1] })
    expect(() => block(Array.from({ length: 501 }, (_, i) => box(i)))).toThrow()
    const spin = { kind: 'lathe', id: 'l', profile: Array.from({ length: 201 }, () => [1, 1]) }
    expect(() => block([spin])).toThrow()
    // A flow is a tube built per point of its path, so the path is bounded too.
    const path = (n: number) => Array.from({ length: n }, (_, i) => [i, 0, 0])
    expect(() => block([{ kind: 'flow', id: 'f', path: path(2) }])).not.toThrow()
    expect(() => block([{ kind: 'flow', id: 'f', path: path(201) }])).toThrow()
    expect(() => block([{ kind: 'flow', id: 'f', path: path(1) }])).toThrow()
  })

  test('a flow has defaults for everything but its path', () => {
    const [actor] = block([
      {
        kind: 'flow',
        id: 'f',
        path: [
          [0, 0, 0],
          [3, 1, 0],
        ],
      },
    ]).actors
    expect(actor).toMatchObject({
      kind: 'flow',
      radius: 0.12,
      speed: 1,
      pattern: 'dash',
      step: 0.8,
      closed: false,
      // Placed and turned like every other actor.
      position: [0, 0, 0],
      scale: 1,
    })
    // No pipe unless one is asked for: a flow on its own is the common case.
    expect(actor).not.toHaveProperty('pipe')
  })

  test('limits the total a project asks for, across all its parts', () => {
    const spin = (i: number) => ({
      kind: 'lathe',
      id: `l${i}`,
      profile: Array.from({ length: 200 }, () => [1, 1]),
    })
    expect(() => block(Array.from({ length: 74 }, (_, i) => spin(i)))).not.toThrow()
    expect(() => block(Array.from({ length: 75 }, (_, i) => spin(i)))).toThrow(/too large/)
    const people = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ kind: 'person', id: `p${i}` }))
    expect(() => block(people(490))).not.toThrow()
    expect(() => block(people(500))).toThrow(/too large/)
  })

  test('keeps the name camera for the camera', () => {
    expect(() => block([{ kind: 'box', id: 'camera', size: [1, 1, 1] }])).toThrow(/reserved/)
  })

  test('names a clip that cannot play', () => {
    const timeline = block([person], [{ at: 0, actor: 'a', clip: 'moonwalk' }]).timeline
    expect(clipProblem(timeline, 'a', ['walk', 'stand'])).toBe(
      '"a" has no clip "moonwalk"; it has walk, stand',
    )
    expect(clipProblem(timeline, 'a', [])).toBe('"a" has no clip "moonwalk"; it has no animations')
    expect(clipProblem(timeline, 'b', [])).toBeUndefined()
    expect(clipProblem(timeline, 'a', ['moonwalk'])).toBeUndefined()
  })

  test('refuses a misspelled field, so a mistake is not silently ignored', () => {
    expect(() => block([{ kind: 'box', id: 'b', size: [1, 1, 1], colour: '#fff' }])).toThrow()
    expect(() => block([person], [{ at: 0, actor: 'a', mvoe: [1, 0, 0] }])).toThrow()
  })
})

describe('rig verbs', () => {
  test('scale takes one number or three, and eases either way', () => {
    const b = block(
      [{ kind: 'box', id: 'a', position: [0, 0, 0], size: [1, 1, 1], scale: [1, 2, 1] }],
      [{ at: 0, actor: 'a', seconds: 2, ease: 'linear', scale: [3, 2, 1] }],
    )
    expect(stageAt(b, 0).actors.get('a')!.scale).toEqual([1, 2, 1])
    expect(stageAt(b, 1).actors.get('a')!.scale).toEqual([2, 2, 1])
    // One number still means all three, which is what every project written so
    // far says.
    const plain = block([{ kind: 'tree', id: 't', scale: 1.5 }])
    expect(stageAt(plain, 0).actors.get('t')!.scale).toEqual([1.5, 1.5, 1.5])
  })

  test('a stretched person still walks at their own height', () => {
    // A stride is as long as the legs taking it: stretching someone sideways
    // must not make their feet skate.
    const wide = block(
      [{ ...person, scale: [3, 1, 1] }],
      [{ at: 0, actor: 'a', seconds: 2, ease: 'linear', move: [WALK_STRIDE * 2, 0, 0] }],
    )
    expect(stageAt(wide, 1).actors.get('a')!.clip).toMatchObject({ name: 'walk' })
    const tall = block(
      [{ ...person, scale: [1, 2, 1] }],
      [{ at: 0, actor: 'a', seconds: 2, ease: 'linear', move: [WALK_STRIDE * 2, 0, 0] }],
    )
    // Twice the height, half the strides over the same ground.
    const speedOf = (b: Stage3d) => stageAt(b, 1).actors.get('a')!.clip!.time
    expect(speedOf(tall)).toBeCloseTo(speedOf(wide) / 2, 5)
  })

  test('tilt and roll ease like the turn does', () => {
    const b = block(
      [{ kind: 'box', id: 'a', size: [1, 1, 1], tilt: 0, roll: 0 }],
      [{ at: 0, actor: 'a', seconds: 2, ease: 'linear', tilt: 90, roll: -45 }],
    )
    const half = stageAt(b, 1).actors.get('a')!
    expect(half.tilt).toBeCloseTo(Math.PI / 4, 5)
    expect(half.roll).toBeCloseTo(-Math.PI / 8, 5)
    const rest = stageAt(b, 5).actors.get('a')!
    expect(rest.tilt).toBeCloseTo(Math.PI / 2, 5)
    expect(rest.roll).toBeCloseTo(-Math.PI / 4, 5)
  })

  test('look points at the point, not near it', () => {
    // The stage writes these as an XYZ Euler, whose forward is
    // (sin y, -sin x cos y, cos x cos y). Rebuilt here from the two angles and
    // compared with the direction itself, so the convention cannot drift.
    const b = block(
      [{ kind: 'box', id: 'a', position: [0, 0, 0], size: [1, 1, 1] }],
      [{ at: 0, actor: 'a', seconds: 0, ease: 'linear', look: [3, 4, 5] }],
    )
    const { rotate: y, tilt: x } = stageAt(b, 1).actors.get('a')!
    const forward = [Math.sin(y) * Math.cos(x), -Math.sin(x), Math.cos(y) * Math.cos(x)]
    const length = Math.hypot(3, 4, 5)
    expect(forward[0]).toBeCloseTo(3 / length, 5)
    expect(forward[1]).toBeCloseTo(4 / length, 5)
    expect(forward[2]).toBeCloseTo(5 / length, 5)
  })

  test('look is measured from where the actor is at the time', () => {
    const b = block(
      [{ kind: 'box', id: 'a', position: [0, 0, 0], size: [1, 1, 1] }],
      [
        { at: 0, actor: 'a', seconds: 2, ease: 'linear', move: [0, 0, 10] },
        { at: 2, actor: 'a', seconds: 0, ease: 'linear', look: [10, 0, 10] },
      ],
    )
    // Standing at [0,0,10] and looking at [10,0,10] is a quarter turn, not the
    // 45 degrees it would be from the origin.
    expect(stageAt(b, 2).actors.get('a')!.rotate).toBeCloseTo(Math.PI / 2, 5)
  })

  test('an actor can sit on another, and says so when it cannot', () => {
    // The hierarchy itself is three's: what this owns is the checking, since an
    // actor attached to nothing, or to a loop, simply never appears.
    const fine = block([
      { kind: 'box', id: 'desk', size: [2, 1, 1] },
      { kind: 'box', id: 'laptop', size: [1, 1, 1], parent: 'desk', position: [0, 1, 0] },
    ])
    expect(stageProblems(fine)).toEqual([])
    const missing = block([{ kind: 'box', id: 'laptop', size: [1, 1, 1], parent: 'desk' }])
    expect(stageProblems(missing)).toEqual(['"laptop" sits on "desk", which is not an actor'])
    const itself = block([{ kind: 'box', id: 'a', size: [1, 1, 1], parent: 'a' }])
    expect(stageProblems(itself)).toContain('"a" is its own parent')
    const loop = block([
      { kind: 'box', id: 'a', size: [1, 1, 1], parent: 'b' },
      { kind: 'box', id: 'b', size: [1, 1, 1], parent: 'a' },
    ])
    expect(stageProblems(loop).some((p) => p.startsWith('these actors sit on each other'))).toBe(
      true,
    )
  })

  test('a parented actor keeps its own local transform, whatever its parent does', () => {
    // The parent moving is the parent's business: the child's numbers are
    // measured inside it, so they do not change with it.
    const b = block(
      [
        { kind: 'box', id: 'belt', size: [8, 1, 1] },
        { kind: 'box', id: 'crate', size: [1, 1, 1], parent: 'belt', position: [0, 1, 0] },
      ],
      [{ at: 0, actor: 'belt', seconds: 2, ease: 'linear', move: [6, 0, 0] }],
    )
    expect(stageAt(b, 1).actors.get('belt')!.position).toEqual([3, 0, 0])
    expect(stageAt(b, 1).actors.get('crate')!.position).toEqual([0, 1, 0])
    expect(stageAt(b, 2).actors.get('crate')!.position).toEqual([0, 1, 0])
  })
})

describe('the post-processing chain', () => {
  test('it is off unless the world asks for it', () => {
    const plain = block([person], [], {})
    expect(plain.world.post).toBeUndefined()
  })

  test('each effect defaults to off, so naming one does not turn on the others', () => {
    const b = parseProject({
      version: 1,
      name: 'x',
      formats: ['16:9'],
      voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
      theme: {
        colors: {
          bg: '#000',
          panel: '#000',
          line: '#000',
          fg: '#fff',
          muted: '#fff',
          accent: '#fff',
          good: '#fff',
          bad: '#fff',
        },
        fonts: { display: 'A', body: 'B', mono: 'C' },
      },
      scenes: [
        {
          id: 's',
          kind: 'blocks',
          caption: '',
          blocks: [{ type: 'stage3d', actors: [person], world: { post: { bloom: 1.2 } } }],
        },
      ],
    })
    const scene = b.scenes[0]
    if (scene.kind !== 'blocks') throw new Error('not blocks')
    const world = (scene.blocks[0] as Stage3d).world
    expect(world.post).toEqual({ bloom: 1.2, bloomFrom: 0.85, grain: 0, depth: 0 })
  })
})

describe('depth of field', () => {
  test("focus is the camera's own distance to what it looks at", () => {
    // So the subject stays sharp through a move, without a second set of numbers
    // to keep in step with the camera's.
    const camera = {
      position: [0, 0, 0] as [number, number, number],
      target: [0, 0, 12] as [number, number, number],
    }
    expect(bokehAt({ depth: 1 }, camera).focus).toBeCloseTo(12, 5)
    expect(bokehAt({ depth: 1 }, { ...camera, position: [3, 4, 0] }).focus).toBeCloseTo(13, 5)
  })

  test('a camera sitting on its own target still has a focus distance', () => {
    // Focus 0 is a division by zero in the pass; nothing stops a project writing
    // a camera and a target at the same point.
    const same = {
      position: [2, 2, 2] as [number, number, number],
      target: [2, 2, 2] as [number, number, number],
    }
    expect(bokehAt({ depth: 1 }, same).focus).toBeGreaterThan(0)
  })

  test('depth scales the blur, and 0 is no blur at all', () => {
    const camera = {
      position: [0, 0, 0] as [number, number, number],
      target: [0, 0, 10] as [number, number, number],
    }
    const off = bokehAt({ depth: 0 }, camera)
    expect([off.aperture, off.maxblur]).toEqual([0, 0])
    const half = bokehAt({ depth: 0.5 }, camera)
    const full = bokehAt({ depth: 1 }, camera)
    expect(half.aperture).toBeCloseTo(full.aperture / 2, 8)
    expect(half.maxblur).toBeCloseTo(full.maxblur / 2, 8)
    // And well under BokehPass's own defaults, which smear the whole frame.
    expect(full.aperture).toBeLessThan(0.025)
    expect(full.maxblur).toBeLessThan(1)
  })
})

describe('the camera field the editor validates against', () => {
  test('it takes a pose or "continue", like the project schema does', () => {
    // The editor's field had the pose-only schema while its label offered
    // "continue": typing what the label said was refused, and the camera never
    // changed.
    expect(Stage3dCameraFieldSchema.safeParse('continue').success).toBe(true)
    expect(Stage3dCameraFieldSchema.safeParse({ view: 'perspective' }).success).toBe(true)
    expect(Stage3dCameraFieldSchema.safeParse('carry on').success).toBe(false)
    expect(Stage3dCameraFieldSchema.safeParse({ view: 'fisheye' }).success).toBe(false)
  })
})

describe('a camera that continues from the last one', () => {
  /** Two 3D scenes, the second asking to carry on from the first. */
  const pair = (second: unknown) =>
    parseProject({
      version: 1,
      name: 'x',
      formats: ['16:9'],
      voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
      theme: {
        colors: {
          bg: '#000',
          panel: '#000',
          line: '#000',
          fg: '#fff',
          muted: '#fff',
          accent: '#fff',
          good: '#fff',
          bad: '#fff',
        },
        fonts: { display: 'A', body: 'B', mono: 'C' },
      },
      scenes: [
        {
          id: 'one',
          kind: 'blocks',
          caption: '',
          blocks: [
            {
              type: 'stage3d',
              actors: [person],
              // The camera pushes in and ends somewhere nobody would guess.
              timeline: [
                { at: 0, actor: 'camera', seconds: 1, move: [8, 6, 9], target: [1, 2, 3], size: 9 },
              ],
              camera: { view: 'perspective', position: [21, 21, 25], tallZoom: 1.4 },
            },
          ],
        },
        {
          id: 'two',
          kind: 'blocks',
          caption: '',
          blocks: [{ type: 'stage3d', actors: [person], camera: second }],
        },
      ],
    })

  const cameras = (p: ReturnType<typeof pair>) =>
    p.scenes.map((s) => {
      if (s.kind !== 'blocks') throw new Error('not blocks')
      return cameraOf(s.blocks[0] as Stage3d)
    })

  test('it starts exactly where the one before it stopped', () => {
    const [first, second] = cameras(withContinuedCameras(pair('continue')))
    const end = stageAt(
      { ...(pair('continue').scenes[0] as { blocks: Stage3d[] }).blocks[0]! },
      stage3dLength((pair('continue').scenes[0] as { blocks: Stage3d[] }).blocks[0]!),
    ).camera

    expect(second!.position).toEqual(end.position)
    expect(second!.target).toEqual(end.target)
    expect(second!.size).toBe(end.size)
    // Not where the first scene began — that is the whole point.
    expect(second!.position).not.toEqual(first!.position)

    // The lens continues too: a cut from isometric to perspective is no match
    // however well the position lines up.
    expect(second!.view).toBe('perspective')
    expect(second!.tallZoom).toBe(1.4)
  })

  test('a camera that says nothing is left alone', () => {
    const plain = { view: 'isometric', position: [1, 2, 3] }
    const [, second] = cameras(withContinuedCameras(pair(plain)))
    expect(second!.position).toEqual([1, 2, 3])
  })

  test('the first 3D scene has nothing to continue from, so it keeps its own', () => {
    const first = pair('continue')
    const resolved = withContinuedCameras({
      ...first,
      scenes: [first.scenes[1]!, first.scenes[0]!],
    })
    const [leading] = cameras(resolved)
    // Asking to continue with nothing before it falls back to the default pose
    // rather than failing the render.
    expect(leading!.position).toEqual([21, 21, 25])
  })
})

describe('the light around a 3D scene', () => {
  const world = (w: unknown) =>
    parseProject({
      version: 1,
      name: 'x',
      formats: ['16:9'],
      voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
      theme: {
        colors: {
          bg: '#000',
          panel: '#000',
          line: '#000',
          fg: '#fff',
          muted: '#fff',
          accent: '#fff',
          good: '#fff',
          bad: '#fff',
        },
        fonts: { display: 'A', body: 'B', mono: 'C' },
      },
      scenes: [
        {
          id: 's',
          kind: 'blocks',
          caption: '',
          blocks: [{ type: 'stage3d', actors: [person], timeline: [], world: w }],
        },
      ],
    })

  test('an HDRI in the project is accepted, .hdr or .exr', () => {
    expect(() => world({ env: 'media/sky.hdr' })).not.toThrow()
    expect(() => world({ env: 'media/sky.exr' })).not.toThrow()
  })

  test('anything else is refused, and says what it wanted', () => {
    expect(() => world({ env: 'media/sky.png' })).toThrow(/\.hdr or \.exr/)
    expect(() => world({ env: 'sky.hdr' })).toThrow(/under media\//)
    expect(() => world({ env: 'media/../../etc/passwd.hdr' })).toThrow(/stays inside media/)
  })

  test('no HDRI is the usual case, and still lights the scene', () => {
    // The built-in room stands in: a PBR material with nothing around it reads
    // black in its metal and reflects nothing at all.
    const scene = world({}).scenes[0]
    if (scene.kind !== 'blocks') throw new Error('not blocks')
    expect((scene.blocks[0] as Stage3d).world.env).toBeUndefined()
  })
})
