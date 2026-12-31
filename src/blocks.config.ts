// Your own block types, on top of the nineteen built in. Like
// transitions.config.ts and actors.config.ts, and read at boot on both sides:
// the server needs `needs()` to work out how long a scene runs, the browser needs
// `mount()` to draw it.
//
// defineBlock only types the nineteen the schema already knows, so a block of
// your own is registered as below until the schema is composed from the registry
// (#152) and its type can join the union:
//
//   registerBlock({
//     type: 'myorg/gauge',
//     needs: (b: { at?: number }) => (b.at ?? 0) + 0.4,
//     mount: (root: HTMLElement) => {
//       const dial = document.createElement('div')
//       root.append(dial)
//       return (local: number) => dial.style.setProperty('--turn', String(local))
//     },
//   } as unknown as BlockDef<never>)
import { type BlockDef, defineBlock, registerBlock } from '@/player/blocks'

export {}

export { defineBlock, registerBlock }
export type { BlockDef }
