import { describe, expect, test } from 'vitest'
import { parseProject, Stage3dCameraFieldSchema } from '@/core/project/project'
import {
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
