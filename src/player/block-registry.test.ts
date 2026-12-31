// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { BLOCKS, type BlockDef, blockDef, registerBlock } from './blocks'

/** Stated here rather than read back from BLOCKS, so a change has to be meant. */
const BUILT_IN = [
  'eyebrow',
  'headline',
  'text',
  'code',
  'editor',
  'stack',
  'run',
  'revise',
  'array',
  'terminal',
  'tree',
  'stamp',
  'cards',
  'chips',
  'icon',
  'gif',
  'doodle',
  'stage3d',
  'end',
]

describe('the block registry', () => {
  test('it holds exactly the nineteen built-in types', () => {
    expect(Object.keys(BLOCKS).sort()).toEqual([...BUILT_IN].sort())
    for (const type of BUILT_IN) expect(blockDef(type), type).toBeDefined()
  })

  test("each block's own type matches the key it is filed under", () => {
    // The two could drift while BLOCKS is still written out by hand; once it is
    // built from the registry they cannot, and this is what says so until then.
    for (const [key, def] of Object.entries(BLOCKS)) expect(def.type, key).toBe(key)
  })

  test('a registered block is found and drawn like any other', () => {
    // Cast, not defineBlock: a registered type is not in the schema's union yet,
    // so nothing can type it until the schema is composed from this registry (#152).
    const gauge = {
      type: 'myorg/gauge',
      needs: (b: { at?: number }) => (b.at ?? 0) + 2,
      mount: (root: HTMLElement) => {
        const dial = document.createElement('i')
        root.append(dial)
        return (local: number) => dial.setAttribute('data-at', String(local))
      },
    } as unknown as BlockDef<never>
    registerBlock(gauge)

    const def = blockDef('myorg/gauge')
    expect(def).toBe(gauge)

    const root = document.createElement('div')
    const paint = (def!.mount as (r: HTMLElement, b: unknown, c: unknown) => (l: number) => void)(
      root,
      {},
      {},
    )
    paint(1.5)
    expect(root.querySelector('i')?.getAttribute('data-at')).toBe('1.5')
  })

  test('two blocks cannot claim the same type', () => {
    expect(() => registerBlock(BLOCKS.text as BlockDef<never>)).toThrow(
      'two blocks are named "text"',
    )
  })

  test('a type nothing registered has nothing to draw it', () => {
    expect(blockDef('myorg/nope')).toBeUndefined()
  })
})
