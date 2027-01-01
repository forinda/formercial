// Your own transitions, on top of the eleven built in. Separate from
// formercial.config.ts on purpose: transitions are drawn in the browser, so this
// file is bundled into the client, while render drivers and voice providers reach
// for ffmpeg and child processes and must stay on the server.
import { PLUGIN_API } from '@/core/plugin-id'
import { type TransitionSpec, defineTransition } from '@/player/transitions'

// Names need a scope: `myorg/luma-wipe`, not `luma-wipe`.
export default [
  // defineTransition({ api: PLUGIN_API, name: 'luma-wipe', defaultSeconds: 0.45, effect: … }),
] satisfies TransitionSpec[] as TransitionSpec[]

export { defineTransition, PLUGIN_API }
