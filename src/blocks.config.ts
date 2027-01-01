// Your own block types, on top of the nineteen built in. Like
// transitions.config.ts and actors.config.ts, and read at boot on both sides:
// the server needs `needs()` to work out how long a scene runs, the browser needs
// `mount()` to draw it.
//
// Your own types need a scope — `myorg/gauge`, not `gauge`. Bare names belong to
// the built-ins, and `formercial/` and `kick/` are reserved.
//
// A block of your own carries its own `schema`, which is what lets a project name
// it. defineBlock types only the nineteen the schema already lists, so register
// yours directly:
//
//   registerBlock({
//     api: PLUGIN_API,
//     type: 'myorg/gauge',
//     schema: z.strictObject({
//       type: z.literal('myorg/gauge'),
//       at: z.number().optional(),
//       turns: z.number().positive(),
//     }),
//     needs: (b: { at?: number }) => (b.at ?? 0) + 0.4,
//     mount: (root: HTMLElement) => {
//       const dial = document.createElement('div')
//       root.append(dial)
//       return (local: number) => dial.style.setProperty('--turn', String(local))
//     },
//   } as unknown as BlockDef<never> & { api: number })
//
// `api` is the plugin API it was built against, as every contribution declares:
// a mismatch is refused here, at boot, rather than part-way through a render.
import { PLUGIN_API } from '@/core/plugin-id'
import { type BlockDef, defineBlock, registerBlock } from '@/player/blocks'

export {}

export { defineBlock, registerBlock, PLUGIN_API }
export type { BlockDef }
