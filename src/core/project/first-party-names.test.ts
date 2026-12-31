import { describe, expect, test } from 'vitest'
import { DEFAULT_THEME, parseProject } from './project'

const project = (scene: Record<string, unknown>) => ({
  version: 1,
  name: 'n',
  formats: ['16:9'],
  theme: DEFAULT_THEME,
  voice: { tts: 'edge-tts', rate: '+0%' },
  scenes: [{ id: 's1', kind: 'blocks', caption: 'hi', blocks: [], ...scene }],
})

/**
 * Part of #153. A plugin's names are scoped and `formercial/` is reserved, so
 * someone writing a project next to a plugin's blocks will reasonably write the
 * first-party ones the same way. Both spellings mean the same thing.
 */
describe('reading a first-party name written with its scope', () => {
  test('a block type', () => {
    const p = parseProject(project({ blocks: [{ type: 'formercial/headline', text: 'hi' }] }))
    const [block] = (p.scenes[0] as { blocks: { type: string }[] }).blocks
    expect(block.type).toBe('headline')
  })

  test('a transition', () => {
    expect(parseProject(project({ transition: 'formercial/wipe' })).scenes[0].transition).toBe(
      'wipe',
    )
  })

  test('a 3D actor kind, nested well inside the project', () => {
    const p = parseProject(
      project({
        blocks: [
          {
            type: 'stage3d',
            actors: [{ kind: 'formercial/box', id: 'a', size: [1, 1, 1] }],
          },
        ],
      }),
    )
    const [block] = (p.scenes[0] as { blocks: { actors: { kind: string }[] }[] }).blocks
    expect(block.actors[0].kind).toBe('box')
  })

  test('the bare name a project already uses still reads', () => {
    const p = parseProject(project({ blocks: [{ type: 'headline', text: 'hi' }] }))
    expect((p.scenes[0] as { blocks: { type: string }[] }).blocks[0].type).toBe('headline')
  })

  test('a scoped name for something that does not exist is still refused', () => {
    // Note this does not prove the "only unwrap known names" check: such a name
    // is refused whether or not its scope is stripped, and the message does not
    // quote the value. The check earns its place by never inventing a name, not
    // by anything visible here.
    expect(() => parseProject(project({ blocks: [{ type: 'formercial/invented' }] }))).toThrow()
    expect(() => parseProject(project({ transition: 'formercial/swoosh' }))).toThrow()
  })

  test('a word that merely starts the same is left alone', () => {
    expect(() => parseProject(project({ blocks: [{ type: 'formercialheadline' }] }))).toThrow()
  })
})
