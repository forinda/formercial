// @vitest-environment happy-dom
import * as THREE from 'three'
import { PLUGIN_API } from '@/core/plugin-id'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import { Stage3dActorsSchema } from '@/core/project/project'
import { actorBuilder, defineActor, registerActorBuilder } from './actors'
// Registers the thirteen built-in builders; it is loaded on demand in the app.
import './stage'

/**
 * Registered here, at the top, because the schema seals when the first project is
 * read — which the tests below do. That is the real order in the app too: the
 * config is read at boot, projects afterwards.
 */
const pipe = defineActor({
  api: PLUGIN_API,
  kind: 'test/pipe',
  schema: z.strictObject({
    kind: z.literal('test/pipe'),
    id: z.string(),
    radius: z.number().positive(),
  }),
  build: (a, _ctx, three) => {
    const root = new three.Group()
    root.add(new three.Mesh(new three.TorusGeometry((a as { radius: number }).radius, 0.2, 8, 24)))
    return { root }
  },
})

/** Stated here rather than read from the registry, so a change has to be meant. */
const BUILT_IN = [
  'box',
  'cylinder',
  'cone',
  'sphere',
  'disc',
  'lathe',
  'road',
  'building',
  'car',
  'person',
  'tree',
  'lamp',
  'model',
]

describe('the actor registry', () => {
  test('every built-in kind has a builder', () => {
    for (const kind of BUILT_IN) expect(actorBuilder(kind), kind).toBeTypeOf('function')
  })

  test('a registered actor validates, and its own builder makes it', async () => {
    const [actor] = Stage3dActorsSchema.parse([{ kind: 'test/pipe', id: 'p1', radius: 2 }])
    expect(actor.kind).toBe('test/pipe')

    const built = await actorBuilder('test/pipe')!(actor, {} as never, THREE)
    const mesh = built.root.children[0] as THREE.Mesh
    expect(mesh.geometry.type).toBe('TorusGeometry')
    expect((mesh.geometry as THREE.TorusGeometry).parameters.radius).toBe(2)
  })

  test('its fields are checked like any other actor', () => {
    expect(
      Stage3dActorsSchema.safeParse([{ kind: 'test/pipe', id: 'p1', radius: -1 }]).success,
    ).toBe(false)
    expect(Stage3dActorsSchema.safeParse([{ kind: 'test/pipe', id: 'p1' }]).success).toBe(false)
  })

  test('a kind nothing registered is refused', () => {
    expect(Stage3dActorsSchema.safeParse([{ kind: 'test/nope', id: 'x' }]).success).toBe(false)
  })

  test('two actors cannot claim the same kind', () => {
    expect(() => registerActorBuilder('box', pipe.build)).toThrow('two actors are named "box"')
  })

  test('an actor built for another plugin API is refused at registration', () => {
    expect(() =>
      defineActor({
        api: 0,
        kind: 'test/aged',
        schema: z.strictObject({ kind: z.literal('test/aged'), id: z.string() }),
        build: pipe.build,
      }),
    ).toThrow('plugin API 0')
    expect(actorBuilder('test/aged')).toBeUndefined()
  })

  test('a kind added after a project has been read is refused, not ignored', () => {
    // zod memoises what z.lazy returns, so a late variant would never be seen.
    // The tests above have read a project, so the schema is sealed by now.
    expect(() =>
      defineActor({
        api: PLUGIN_API,
        kind: 'test/late',
        schema: z.strictObject({ kind: z.literal('test/late'), id: z.string() }),
        build: pipe.build,
      }),
    ).toThrow('settled once a project has been read')
  })
})
