// Your own 3D actor kinds, on top of the thirteen built in. Like
// transitions.config.ts, and for the same reason: an actor's shape has to be
// known when a project is read, which happens on the server and in the browser,
// so this file holds no Three.js import. Your `build` is handed the library.
//
//   defineActor({
//     api: PLUGIN_API,
//     kind: 'myorg/pipe',
//     schema: z.strictObject({ kind: z.literal('myorg/pipe'), id: z.string(), … }),
//     build: (a, ctx, three) => {
//       const root = new three.Group()
//       root.add(new three.Mesh(new three.TorusGeometry(a.radius, 0.2, 12, 48)))
//       return { root }   // where it goes is stageAt's business, never yours
//     },
//     cost: 14_000,   // rough vertices, against the stage budget; or (a) => …
//   })
//
// `cost` is optional and defaults to what a box costs. Declare it if the kind
// builds more than that: the budget is there to refuse a stage the browser
// cannot draw, and a kind that under-declares is the one case it waves through.
// Kinds need a scope: `myorg/pipe`, not `pipe`.
import { PLUGIN_API } from '@/core/plugin-id'
import { defineActor } from '@/player/stage3d/actors'

export default []

export { defineActor, PLUGIN_API }
