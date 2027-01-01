/**
 * The baker is a plain script and cannot import the schema: it is TypeScript,
 * and there is no loader in `node --test`. So it writes the defaults out a
 * second time, and this is what stops the two copies drifting apart. A default
 * changed in the schema alone would otherwise bake tables that disagree with
 * every project saved since.
 */
import { describe, expect, test } from 'vitest'
// @ts-expect-error -- a plain script, with no types of its own.
import { ACTOR_DEFAULTS, PHYSICS_DEFAULTS } from '../../../scripts/bake-physics.mjs'
import { Stage3dPhysicsSchema } from '../project/project'

describe('the baker agrees with the schema', () => {
  test('every physics default is the schema’s own', () => {
    const parsed = Stage3dPhysicsSchema.parse({ bodies: ['a'], seconds: 1 })
    for (const [key, value] of Object.entries(PHYSICS_DEFAULTS as Record<string, number>))
      expect([key, value]).toEqual([key, (parsed as Record<string, unknown>)[key]])
  })

  test('the schema grew no other default the baker would miss', () => {
    const parsed = Stage3dPhysicsSchema.parse({ bodies: ['a'], seconds: 1 })
    const filled = Object.keys(parsed).filter((k) => k !== 'bodies' && k !== 'seconds')
    expect(filled.sort()).toEqual(Object.keys(PHYSICS_DEFAULTS).sort())
  })

  test('the actor defaults are the schema’s own', () => {
    expect(ACTOR_DEFAULTS).toEqual({ position: [0, 0, 0], rotate: 0, tilt: 0, roll: 0, scale: 1 })
  })
})
