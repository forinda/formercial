// How one scene gives way to the next, as a pure function of progress: no clocks
// or randomness, so a moment in a transition always draws the same frame. The
// breaking effects cut the old scene's picture with one clip path instead of
// copying it into pieces, which keeps them cheap to render.
import { clamp, EASES } from './ease'
import { checkPluginId } from '@/core/plugin-id'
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
  /**
   * Outlines of the broken pieces. Scenes often share a background, and without
   * these the pieces would be invisible against the same color behind them.
   */
  edges?: string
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

/** The old picture cracks down the middle, and the halves pull apart. */
function broken(p: number, w: number, h: number) {
  const steps = 9
  const crack = Array.from({ length: steps + 1 }, (_, i): [number, number] => [
    w / 2 + (seeded(i) - 0.5) * w * 0.14,
    (i / steps) * h,
  ])
  const away = p * p * w * 0.62
  const tilt = p * p * h * 0.12
  const left: [number, number][] = [
    [-away, -tilt],
    ...crack.map(([x, y]): [number, number] => [x - away, y - tilt]),
    [-away, h - tilt],
  ]
  const right: [number, number][] = [
    [w + away, tilt],
    [w + away, h + tilt],
    ...[...crack].reverse().map(([x, y]): [number, number] => [x + away, y + tilt]),
  ]
  return [shape(left), shape(right)]
}

/** Glass: triangles fly out from where it was struck, shrinking as they go. */
function shards(p: number, w: number, h: number) {
  const cols = w >= h ? 8 : 5
  const rows = w >= h ? 5 : 8
  const corner = (c: number, r: number): [number, number] => {
    const inside = c > 0 && c < cols && r > 0 && r < rows
    const seed = c * 31 + r * 7
    return [
      ((c + (inside ? (seeded(seed) - 0.5) * 0.7 : 0)) / cols) * w,
      ((r + (inside ? (seeded(seed + 1) - 0.5) * 0.7 : 0)) / rows) * h,
    ]
  }
  const diagonal = Math.hypot(w, h)
  const out: string[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [a, b, d, e] = [corner(c, r), corner(c + 1, r), corner(c + 1, r + 1), corner(c, r + 1)]
      for (const [t, tri] of [
        [0, [a, b, d]],
        [1, [a, d, e]],
      ] as const) {
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3
        const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3
        const seed = (r * cols + c) * 2 + t
        const from = Math.hypot(cx - w * 0.42, cy - h * 0.38) / diagonal
        // Timed so that every piece has gone by the end.
        const q = clamp((p - from * 0.6 - seeded(seed) * 0.09) / 0.5)
        if (q >= 1) continue
        const dx = (cx - w * 0.42) * q * q * 1.3
        const dy = (cy - h * 0.38) * q * q * 1.3 + q * q * h * 0.35
        const turn = (seeded(seed + 500) - 0.5) * 2.6 * q
        const size = 1 - q
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
        out.push(
          shape(
            tri.map(([x, y]): [number, number] => {
              const [ox, oy] = [(x - cx) * size, (y - cy) * size]
              return [cx + dx + ox * cos - oy * sin, cy + dy + ox * sin + oy * cos]
            }),
          ),
        )
      }
    }
  }
  return out
}

/** Crumbling: small pieces drop away, from the bottom up. */
function crumbs(p: number, w: number, h: number) {
  const size = Math.max(w, h) / 16
  const cols = Math.ceil(w / size)
  const rows = Math.ceil(h / size)
  const out: string[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const q = clamp((p - ((rows - 1 - r) / rows) * 0.5 - seeded(r * cols + c) * 0.18) / 0.3)
      if (q >= 1) continue
      const fall = q * q * h * 0.5
      const side = size * (1 - q * 0.75)
      const x = c * size + (size - side) / 2 + (seeded(r * cols + c + 900) - 0.5) * q * size * 2
      const y = r * size + (size - side) / 2 + fall
      out.push(
        shape([
          [x, y],
          [x + side, y],
          [x + side, y + side],
          [x, y + side],
        ]),
      )
    }
  }
  return out
}

const breaking = (shapes: string[]): Effect => ({
  oldOnTop: true,
  incoming: {},
  outgoing: { clipPath: clip(shapes) },
  edges: shapes.join(' '),
})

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
      const lit = `brightness(${n(1 - 0.45 * Math.sin(Math.PI * p))})`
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
  defineTransition({
    name: 'break',
    defaultSeconds: 0.8,
    opening: showScene,
    effect: (p, w, h) => breaking(broken(p, w, h)),
  }),
  defineTransition({
    name: 'shatter',
    defaultSeconds: 1,
    opening: showScene,
    effect: (p, w, h) => breaking(shards(p, w, h)),
  }),
  defineTransition({
    name: 'crumble',
    defaultSeconds: 1.1,
    opening: showScene,
    effect: (p, w, h) => breaking(crumbs(p, w, h)),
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
