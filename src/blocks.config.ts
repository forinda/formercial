// Your own block types, on top of the nineteen built in. Like
// transitions.config.ts and actors.config.ts, and read at boot on both sides:
// the server needs `needs()` to work out how long a scene runs, the browser needs
// `mount()` to draw it.
//
//   registerBlock(
//     defineBlock({
//       type: 'myorg/gauge',
//       needs: (b) => (b.at ?? 0) + 0.4,
//       mount: (root, b) => {
//         const dial = document.createElement('div')
//         root.append(dial)
//         return (local) => { dial.style.setProperty('--turn', String(local)) }
//       },
//     }),
//   )
import { defineBlock, registerBlock } from '@/player/blocks'

export {}

export { defineBlock, registerBlock }
