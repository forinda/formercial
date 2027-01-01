// The actor registry: what each kind of thing on a 3D stage is made of.
//
// Deliberately free of any Three.js import at runtime — only its types, which are
// erased. src/actors.config.ts is read when the app boots, on the server as well
// as in the browser, and Three.js is large enough that stage.ts is loaded on
// demand. So a plugin's `build` is handed the library instead of importing it,
// which also means every actor draws with the one instance the stage uses.
import type * as THREE from 'three'
import type { z } from 'zod'
import { checkApi, checkPluginId } from '@/core/plugin-id'
import { registerActorCost, registerActorSchema, type ActorCost } from '@/core/project/project'
import type { BlockCtx } from '../blocks'
import type { ActorState, Stage3d, StageState } from './timeline'

export type Actor = Stage3d['actors'][number]
export type Built = {
  root: THREE.Object3D
  /** Where the actor is at this moment. Only stageAt decides that; see below. */
  update?(s: ActorState): void
  /** Drives a loaded model's own animation clips, and names the ones it has. */
  mixer?: { pose(clip: ActorState['clip']): void; names(): string[] }
  /**
   * What this actor looks like at a moment of scene time, where that is not a
   * transform: a pattern's offset, a shader's clock.
   *
   * Given the time, never a step from the last frame. The same rule as
   * `update`: whatever it sets must be a function of `seconds` alone, or the
   * frame stops being drawable in any order.
   */
  tick?(seconds: number): void
  /**
   * What this actor looks like when what it shows is another actor's motion:
   * an arrow along a velocity, a trail behind a path.
   *
   * It is given the moment and a way to ask what the whole stage looked like
   * at any other moment, because a velocity is a difference between two times
   * and a trail is a handful of past ones. Sampling is how it stays drawable
   * in any order: the overlay reads times, it never remembers them.
   */
  watch?(seconds: number, stageAt: (t: number) => StageState): void
}

/**
 * Makes the objects for one actor. It may create whatever it likes, but it must
 * not decide where anything is at time `t`: that is `stageAt`'s job alone, read
 * back through `update`. An actor that moves itself here, or keeps a position
 * between frames, breaks the promise that any frame can be drawn in any order.
 */
export type ActorBuild = (
  actor: Actor,
  ctx: BlockCtx,
  three: typeof THREE,
) => Built | Promise<Built>

const BUILDERS = new Map<string, ActorBuild>()

export function registerActorBuilder(kind: string, build: ActorBuild) {
  if (BUILDERS.has(kind)) throw new Error(`two actors are named "${kind}"`)
  BUILDERS.set(kind, build)
}

export const actorBuilder = (kind: string) => BUILDERS.get(kind)

/**
 * One actor, declared once: the shape a project writes and the objects it makes.
 * The schema is registered straight away, because projects are read before the
 * stage ever loads; the builder waits in the map until something draws it.
 */
export function defineActor<S extends z.ZodObject>(spec: {
  kind: string
  schema: S
  build: ActorBuild
  /**
   * The plugin API this actor was built against, as every contribution
   * declares. A kind written for an older `BlockCtx` is refused here, at
   * registration, rather than when a stage first tries to draw it.
   */
  api: number
  /**
   * What one of these charges against the stage budget, in rough vertices: a
   * number, or a function of the actor when it depends on what it was given.
   * Left out, it pays the default, which is what a built-in box costs.
   *
   * Declare it if the kind builds more than that. The budget exists to refuse
   * a stage the browser cannot draw, and a kind that under-declares is the one
   * case it would wave through.
   */
  cost?: ActorCost
}) {
  checkApi('actor', spec.kind, spec.api)
  checkPluginId('actor kind', spec.kind)
  registerActorSchema(spec.schema)
  registerActorBuilder(spec.kind, spec.build)
  if (spec.cost !== undefined) registerActorCost(spec.kind, spec.cost)
  return spec
}
