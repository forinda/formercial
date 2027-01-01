// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { PLUGIN_API } from '@/core/plugin-id'
import { z } from 'zod'
import { DEFAULT_THEME, ProjectSchema } from '@/core/project/project'
import { type BlockDef, registerBlock } from './blocks'

/**
 * Registered at the top, before anything parses: the schema seals when the first
 * project is read. That is the order in the app too — the config at boot, then
 * projects.
 */
const gauge = {
  api: PLUGIN_API,
  type: 'myorg/gauge',
  schema: z.strictObject({
    type: z.literal('myorg/gauge'),
    at: z.number().optional(),
    turns: z.number().positive(),
  }),
  needs: (b: { at?: number }) => (b.at ?? 0) + 0.4,
  mount: () => () => {},
} as unknown as BlockDef<never> & { api: number }
registerBlock(gauge)

const project = (block: unknown) => ({
  version: 1,
  name: 'n',
  formats: ['16:9'],
  theme: DEFAULT_THEME,
  voice: { tts: 'edge-tts', rate: '+0%' },
  scenes: [{ id: 's1', kind: 'blocks', caption: 'hi', blocks: [block] }],
})

describe('a block type a plugin registers', () => {
  test('a project can name it, which is the whole point', () => {
    const parsed = ProjectSchema.parse(project({ type: 'myorg/gauge', turns: 2 }))
    const scene = parsed.scenes[0] as { blocks: { type: string }[] }
    expect(scene.blocks[0].type).toBe('myorg/gauge')
  })

  test('its own fields are checked like any other block', () => {
    expect(ProjectSchema.safeParse(project({ type: 'myorg/gauge', turns: -1 })).success).toBe(false)
    expect(ProjectSchema.safeParse(project({ type: 'myorg/gauge' })).success).toBe(false)
    // strictObject: a field it never declared is refused, not quietly carried.
    expect(
      ProjectSchema.safeParse(project({ type: 'myorg/gauge', turns: 1, extra: 1 })).success,
    ).toBe(false)
  })

  test('a type nothing registered is still refused', () => {
    expect(ProjectSchema.safeParse(project({ type: 'myorg/nope' })).success).toBe(false)
  })

  test('the schema a tool reads still describes it', () => {
    // The project_schema MCP tool is z.toJSONSchema of this, so a registered
    // block has to appear there or nothing can be written against it.
    const json = JSON.stringify(z.toJSONSchema(ProjectSchema, { io: 'input' }))
    expect(json).toContain('myorg/gauge')
    expect(json).toContain('turns')
  })

  test('a type added after a project has been read is refused, not ignored', () => {
    expect(() =>
      registerBlock({
        api: PLUGIN_API,
        type: 'myorg/late',
        schema: z.strictObject({ type: z.literal('myorg/late') }),
        needs: () => 0,
        mount: () => () => {},
      } as unknown as BlockDef<never> & { api: number }),
    ).toThrow('settled once a project has been read')
  })
})
