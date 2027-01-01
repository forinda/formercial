// How one scene gives way to the next, as a pure function of progress: no clocks
// or randomness, so a moment in a transition always draws the same frame.
import { clamp, EASES } from './ease'
import { checkApi, checkPluginId } from '@/core/plugin-id'
import { registerTransitionName } from '@/core/project/project'

export type Look = {
  opacity?: number
  /** Percent of the scene's width to shift it right. */
  shift?: number
  transform?: string
  clipPath?: string
  /**
   * A CSS mask, for an edge that is not a hard line.
   *
   * `clipPath` can only cut: every wipe here has the same one-pixel edge. A
   * gradient mask feathers it, and a mask built from a luma ramp wipes along
   * the picture rather than across the frame.
   */
  mask?: string
  /**
   * A CSS filter, for the things CSS transforms cannot say.
   *
   * A brightness ramp for a surface turning under a light, or an SVG filter
   * referenced by url(#id) — `feGaussianBlur stdDeviation="N 0"` for the
   * one-directional blur of a whip pan, which `blur()` cannot do, or
   * `feTurbulence` with a fixed seed, which Chromium specifies exactly and so
   * stays a pure function of the time like everything else here.
   */
  filter?: string
}
export type Effect = {
  incoming: Look
  outgoing?: Look
  /** The old scene stays above the new one and is what moves. */
  oldOnTop?: boolean
}

/**
 * One transition, whole: its name, how long it runs by default, what it draws,
 * and what it does as the very first scene.
 *
 * It used to take three places to add one — a name in `TRANSITIONS`, a `case` in
 * a switch, and a row in a duration table kept in step with both, plus a fourth
 * for the four that need special handling when there is nothing to transition
 * from. A transition now carries all of that itself.
 */
export type TransitionSpec = {
  /** Matched against a scene's `transition`, so it is also the name projects use. */
  name: string
  /** Used when a scene does not set `transitionSeconds`. */
  defaultSeconds: number
  /** What each scene looks like `p` of the way through (0 to 1), in a `w` by `h` stage. */
  effect(p: number, w: number, h: number): Effect
  /**
   * The first scene, with nothing before it. Left out, the transition plays over
   * the stage as usual; effects that need an old picture to break or turn away
   * from give one that simply shows the scene.
   */
  opening?(p: number, w: number, h: number): Effect
  /**
   * The plugin API this transition was built against, as every contribution
   * declares. Checked when it is registered, so a transition written against
   * an older `Effect` is refused at boot rather than at the cut.
   *
   * The eleven built in do not carry one: they are this build, not a
   * contribution to it.
   */
  api?: number
}

export const defineTransition = (spec: TransitionSpec): TransitionSpec => spec

/** Nothing to transition from: just show it. */
const showScene = (): Effect => ({ incoming: {} })

const ease = EASES.softOut
const n = (x: number) => Math.round(x * 10) / 10
/** The same number for the same seed, everywhere: a stand-in for randomness. */
const seeded = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}
const shape = (points: [number, number][]) =>
  `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L')} Z`
const clip = (shapes: string[]) =>
  shapes.length ? `path("${shapes.join(' ')}")` : 'polygon(0 0, 0 0, 0 0)'

function blinds(p: number, w: number, h: number) {
  const count = 8
  const strip = w / count
  return Array.from({ length: count }, (_, i) =>
    shape([
      [i * strip, 0],
      [i * strip + strip * p, 0],
      [i * strip + strip * p, h],
      [i * strip, h],
    ]),
  )
}

export const TRANSITION_SPECS: TransitionSpec[] = [
  defineTransition({ name: 'cut', defaultSeconds: 0.45, effect: () => ({ incoming: {} }) }),
  defineTransition({
    name: 'fade',
    defaultSeconds: 0.45,
    effect: (p) => ({ incoming: { opacity: ease(p) } }),
  }),
  defineTransition({
    name: 'slide',
    defaultSeconds: 0.45,
    effect: (p) => ({ incoming: { opacity: ease(p), shift: (1 - ease(p)) * 6 } }),
  }),
  defineTransition({
    name: 'wipe',
    defaultSeconds: 0.45,
    effect: (p) => ({ incoming: { clipPath: `inset(0 ${n((1 - ease(p)) * 100)}% 0 0)` } }),
  }),
  defineTransition({
    name: 'zoom',
    defaultSeconds: 0.45,
    effect: (p) => ({
      incoming: { opacity: ease(p), transform: `scale(${(0.82 + 0.18 * ease(p)).toFixed(3)})` },
      outgoing: { transform: `scale(${(1 + 0.12 * ease(p)).toFixed(3)})` },
    }),
  }),
  defineTransition({
    name: 'iris',
    defaultSeconds: 0.45,
    effect: (p) => ({ incoming: { clipPath: `circle(${n(ease(p) * 72)}% at 50% 50%)` } }),
  }),
  defineTransition({
    name: 'flip',
    defaultSeconds: 0.7,
    opening: showScene,
    effect: (p, w) => {
      const depth = `perspective(${Math.round(Math.max(w * 1.6, 1))}px)`
      // The halves stop short of edge-on and overlap there. A face turned the
      // full 90 degrees has no width, and with the other side still hidden the
      // entire frame was var(--bg) for a frame or two: a flip that dissolved
      // through flat colour. At 78 degrees a face is always presenting, and the
      // sign change at the midpoint reads as the card carrying on round.
      const TURN = 78
      // And it reads as a lit surface rather than a dissolve: a face turning
      // away from the light darkens, deepest where it is nearest edge-on.
      // Three places, not n()'s one: a tenth is a fifth of the whole ramp, which
      // reads as four steps and a long flat middle rather than a turning surface.
      const lit = `brightness(${(1 - 0.45 * Math.sin(Math.PI * p)).toFixed(3)})`
      return p < 0.5
        ? {
            oldOnTop: true,
            incoming: { opacity: 0 },
            outgoing: { transform: `${depth} rotateY(${n(p * 2 * TURN)}deg)`, filter: lit },
          }
        : {
            incoming: {
              transform: `${depth} rotateY(${n((p - 1) * 2 * TURN)}deg)`,
              filter: lit,
            },
            // Past halfway it's turned away: only the new side shows.
            outgoing: { opacity: 0 },
          }
    },
  }),
  defineTransition({
    name: 'blinds',
    defaultSeconds: 0.45,
    effect: (p, w, h) => ({ incoming: { clipPath: clip(blinds(ease(p), w, h)) } }),
  }),
]

const BY_NAME = new Map<string, TransitionSpec>()
for (const spec of TRANSITION_SPECS) {
  if (BY_NAME.has(spec.name)) throw new Error(`two transitions are named "${spec.name}"`)
  BY_NAME.set(spec.name, spec)
}

/**
 * Add transitions from src/formercial.config.ts, so a plugin can ship one without
 * touching the schema's list. Called on the server by createRegistry and in the
 * browser by the client entry, since the effects have to be in both: the schema
 * validates names there, and the player draws them here.
 */
export function registerTransitions(specs: TransitionSpec[]) {
  for (const spec of specs) {
    checkPluginId('transition', spec.name)
    // Required of anything coming through this door: registerTransitions is
    // only ever called with contributions, the built-ins being seeded directly.
    checkApi('transition', spec.name, spec.api ?? 0)
    if (BY_NAME.has(spec.name)) throw new Error(`two transitions are named "${spec.name}"`)
    BY_NAME.set(spec.name, spec)
    registerTransitionName(spec.name)
  }
}

/** The registered transition, or `cut` for a name nothing claims. */
const spec = (kind: string): TransitionSpec => BY_NAME.get(kind) ?? BY_NAME.get('cut')!

export const defaultSeconds = (kind: string) => spec(kind).defaultSeconds

/** What each scene looks like `p` of the way through (0 to 1), in a `w` by `h` stage. */
export function transitionEffect(kind: string, p: number, w: number, h: number): Effect {
  return spec(kind).effect(p, w, h)
}

/**
 * The first scene, with nothing before it: a transition that needs an old
 * picture says so with its own `opening`, and the rest play over the stage.
 */
export function openingEffect(kind: string, p: number, w: number, h: number): Effect {
  const t = spec(kind)
  return (t.opening ?? t.effect)(p, w, h)
}
