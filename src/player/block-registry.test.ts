// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { PLUGIN_API } from '@/core/plugin-id'
import { type BlockDef, blockDef, blockDefs, defineBlock, registerBlock } from './blocks'

/** Stated here rather than read back from the registry, so a change has to be meant. */
const BUILT_IN = [
  // Stands in for a block the project carries itself; the player swaps in the
  // project's own when it has one.
  'plugin',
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
  let gauge: BlockDef<never> & { api: number }

  test('it holds exactly the twenty built-in types', () => {
    expect(
      blockDefs()
        .map((d) => d.type)
        .sort(),
    ).toEqual([...BUILT_IN].sort())
    for (const type of BUILT_IN) expect(blockDef(type), type).toBeDefined()
  })

  test('each block is filed under its own type', () => {
    for (const def of blockDefs()) expect(blockDef(def.type), def.type).toBe(def)
  })

  test('defineBlock works out which block it is from the type it is given', () => {
    // A compile-time test: `T` used to appear only inside Extract<Block, …>, which
    // TypeScript cannot infer from, so `b` came out as the whole union and every
    // standalone call needed defineBlock<'text'>(…). Reading b.text here fails
    // typecheck if that regresses.
    const def = defineBlock({
      type: 'text',
      needs: (b) => (b.at ?? 0) + b.text.length,
      mount: () => () => {},
    })
    expect(def.needs({ type: 'text', text: 'abcd' } as never)).toBe(4)
  })

  test('a registered block is found and drawn like any other', () => {
    // Cast, not defineBlock: a registered type is not in the schema's union yet,
    // so nothing can type it until the schema is composed from this registry (#152).
    gauge = {
      api: PLUGIN_API,
      type: 'myorg/gauge',
      needs: (b: { at?: number }) => (b.at ?? 0) + 2,
      mount: (root: HTMLElement) => {
        const dial = document.createElement('i')
        root.append(dial)
        return (local: number) => dial.setAttribute('data-at', String(local))
      },
    } as unknown as BlockDef<never> & { api: number }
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
    expect(() => registerBlock(gauge)).toThrow('two blocks are named "myorg/gauge"')
  })

  test('a type without a scope, or in a reserved one, is refused', () => {
    const named = (type: string) =>
      ({ ...gauge, type }) as unknown as BlockDef<never> & { api: number }
    expect(() => registerBlock(named('gauge'))).toThrow('needs a scope')
    expect(() => registerBlock(named('formercial/gauge'))).toThrow('reserved')
    expect(() => registerBlock(named('kick/gauge'))).toThrow('reserved')
  })

  test('a block built for another plugin API is refused at registration', () => {
    // Mid-render is the wrong place to learn that a block wants a BlockCtx this
    // build stopped offering: the names it would reach for are simply absent.
    const aged = { ...gauge, type: 'myorg/aged', api: 0 } as unknown as BlockDef<never> & {
      api: number
    }
    expect(() => registerBlock(aged)).toThrow('plugin API 0')
    expect(blockDef('myorg/aged')).toBeUndefined()
  })

  test('a type nothing registered has nothing to draw it', () => {
    expect(blockDef('myorg/nope')).toBeUndefined()
  })
})
