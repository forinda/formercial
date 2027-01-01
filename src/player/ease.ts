/** A fraction held to 0..1, which is where every curve below expects to start. */
export const clamp = (x: number) => Math.min(1, Math.max(0, x))

/**
 * The curves anything in the player may be eased with.
 *
 * There was one curve, cubic-out, inlined four times in blocks.ts and declared
 * a fifth time in stage3d/timeline.ts, so nothing could ease differently
 * without someone writing another polynomial by hand. The 3D side's action
 * schema names a subset of these; the names below are the whole vocabulary.
 */
export type Ease = 'linear' | 'in' | 'out' | 'inout' | 'softOut' | 'back' | 'spring' | 'drop'

/**
 * Each takes 0..1 and returns the eased fraction. `back` and `spring`
 * deliberately leave 0..1 in the middle — that overshoot is the point of them —
 * so a caller that cannot take a value above 1 (an opacity, a progress bar)
 * wants `out` or `inout` instead.
 */
export const EASES: Record<Ease, (x: number) => number> = {
  linear: (x) => x,
  in: (x) => x * x * x,
  out: (x) => 1 - (1 - x) ** 3,
  inout: (x) => x * x * (3 - 2 * x),
  // Gentler than `out`: a quadratic, which is what the transitions have always
  // used. Kept as its own name rather than folded into `out`, because making
  // them share a curve would change how every transition feels.
  softOut: (x) => 1 - (1 - x) ** 2,
  // Overshoots about 10 % and comes back: an arrival with weight behind it.
  back: (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
  // What falling does: distance goes with the square of the time. Anything
  // gentler reads as floating, and `in` (a cube) reads as being pulled down.
  drop: (x) => x * x,
  // Overshoots and rings down to rest. Pinned at both ends, because the decay
  // alone does not quite reach 1 and a block that stops 2 % short of its place
  // is a bug you only see at the end of the move.
  spring: (x) =>
    x <= 0 ? 0 : x >= 1 ? 1 : 2 ** (-10 * x) * Math.sin(((10 * x - 0.75) * (2 * Math.PI)) / 3) + 1,
}

/** Ease a fraction that may fall outside 0..1, which most callers' do. */
export const ease = (name: Ease, x: number) => EASES[name](clamp(x))
