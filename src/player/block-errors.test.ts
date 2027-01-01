// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { PLUGIN_API } from '@/core/plugin-id'
import { z } from 'zod'
import { DEFAULT_THEME, ProjectSchema } from '@/core/project/project'
import { type BlockDef, registerBlock } from './blocks'

registerBlock({
  api: PLUGIN_API,
  type: 'myorg/gauge',
  schema: z.strictObject({ type: z.literal('myorg/gauge'), turns: z.number().positive() }),
  needs: () => 0,
  mount: () => () => {},
} as unknown as BlockDef<never> & { api: number })

const project = (...blocks: unknown[]) => ({
  version: 1,
  name: 'n',
  formats: ['16:9'],
  theme: DEFAULT_THEME,
  voice: { tts: 'edge-tts', rate: '+0%' },
  scenes: [{ id: 's1', kind: 'blocks', caption: 'hi', blocks }],
})
const issues = (...blocks: unknown[]) =>
  ProjectSchema.safeParse(project(...blocks)).error?.issues ?? []

/**
 * #152 expected a union composed at runtime to blunt these. It did not, and
 * these tests are here to keep it that way: the person writing a project needs
 * to be told which block is wrong, not that something somewhere is.
 */
describe('what a bad block says', () => {
  test('a missing field names the block and the field', () => {
    const [issue] = issues({ type: 'text' })
    expect(issue.path).toEqual(['scenes', 0, 'blocks', 0, 'text'])
  })

  test('it names the right block when it is not the first', () => {
    const [issue] = issues({ type: 'text', text: 'fine' }, { type: 'code', lang: 'ts' })
    expect(issue.path).toEqual(['scenes', 0, 'blocks', 1, 'source'])
  })

  test('an unknown type lists what it could have been, registered types included', () => {
    const [issue] = issues({ type: 'nope' })
    const options = (issue as { options?: string[] }).options ?? []
    expect(options).toContain('headline')
    // The point: a plugin's block is offered too, or the message would send
    // someone looking for a typo in a name that is in fact available.
    expect(options).toContain('myorg/gauge')
    expect(issue.path).toEqual(['scenes', 0, 'blocks', 0, 'type'])
  })

  test("a registered block's own field is reported like any other", () => {
    const [issue] = issues({ type: 'myorg/gauge', turns: -1 })
    expect(issue.path).toEqual(['scenes', 0, 'blocks', 0, 'turns'])
  })
})
