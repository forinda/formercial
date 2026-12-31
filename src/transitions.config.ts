// Your own transitions, on top of the eleven built in. Separate from
// formercial.config.ts on purpose: transitions are drawn in the browser, so this
// file is bundled into the client, while render drivers and voice providers reach
// for ffmpeg and child processes and must stay on the server.
import { type TransitionSpec, defineTransition } from '@/player/transitions'

// Names need a scope: `myorg/luma-wipe`, not `luma-wipe`.
export default [
  // defineTransition({ name: 'luma-wipe', defaultSeconds: 0.45, effect: (p) => ({ … }) }),
] satisfies TransitionSpec[] as TransitionSpec[]

export { defineTransition }
