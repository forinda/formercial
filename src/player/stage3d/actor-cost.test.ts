// A registered kind pays what it declared, not the default.
import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import {
  actorCost,
  DEFAULT_ACTOR_COST,
  registerActorCost,
  registerActorSchema,
  parseProject,
  starterProject,
} from '@/core/project/project'

const actor = (kind: string) => ({ kind }) as never

describe('what an actor charges against the stage budget', () => {
  test('a kind that declares nothing pays the default', () => {
    expect(actorCost(actor('someone-elses-thing'))).toBe(DEFAULT_ACTOR_COST)
  })

  test('a kind that declares a number pays it', () => {
    registerActorCost('myorg/slab', 400_000)
    expect(actorCost(actor('myorg/slab'))).toBe(400_000)
  })

  test('and one whose cost depends on what it was given is asked', () => {
    registerActorCost('myorg/swarm', (a) => (a as unknown as { count: number }).count * 1_000)
    expect(actorCost({ kind: 'myorg/swarm', count: 12 } as never)).toBe(12_000)
  })

  test('a stage of expensive registered actors is refused, which is the point', () => {
    registerActorSchema(z.object({ kind: z.literal('myorg/world'), id: z.string() }))
    registerActorCost('myorg/world', 3_000_000)
    const tooMuch = {
      ...starterProject('Heavy'),
      scenes: [
        {
          id: 's',
          kind: 'blocks',
          caption: '',
          blocks: [
            {
              type: 'stage3d',
              actors: [
                { kind: 'myorg/world', id: 'a' },
                { kind: 'myorg/world', id: 'b' },
              ],
            },
          ],
        },
      ],
    }
    // Two of them are over the five-million budget; at the old flat default
    // they would have come to four thousand and sailed through.
    expect(() => parseProject(tooMuch)).toThrow(/too large to draw/)
  })
})
