/**
 * The default transition sounds, as arithmetic rather than as files.
 *
 * #141 asks for "a default pack of short, licence-clear sounds shipped with the
 * app". Synthesising them is the cheaper half of that sentence: there is no
 * pack to ship, nothing to license, nothing to stage into a work folder and
 * nothing added to the published tarball but this file. Every sample below is
 * computed, so the same cut sounds the same on every machine and in every
 * re-render, which the purity contract wants anyway.
 *
 * A project that wants its own sound still has one: `sounds` on a scene names a
 * file under `media/`, and that path has always won. This is only what plays
 * when a project has said nothing at all.
 */

export const SR = 48000

/** A block of mono samples, -1 to 1. */
export type Samples = Float64Array<ArrayBufferLike>

/**
 * mulberry32, seeded with a constant.
 *
 * `Math.random` would make a whoosh that differs between two renders of one
 * project, which breaks the promise that a frame — or here, a second of audio —
 * is a pure function of its time.
 */
export function noise(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5
  }
}

/** Attack, hold, release, as fractions of the whole. */
export function envelope(n: number, attack: number, release: number, curve = 2): Samples {
  const out = new Float64Array(n)
  const a = Math.max(1, Math.round(n * attack))
  const r = Math.max(1, Math.round(n * release))
  for (let i = 0; i < n; i++) {
    if (i < a) out[i] = (i / a) ** curve
    else if (i >= n - r) out[i] = ((n - i) / r) ** curve
    else out[i] = 1
  }
  return out
}

/**
 * Noise through a state-variable band-pass whose centre slides `f0` to `f1`.
 *
 * The slide is the whole point. A band-pass at one frequency is a hiss; the ear
 * hears movement only when the centre moves, which is what makes a whoosh a
 * whoosh rather than a burst of noise.
 */
function sweep(dur: number, f0: number, f1: number, q = 2, seed = 0x5f3a): Samples {
  const n = Math.round(SR * dur)
  const rnd = noise(seed)
  // Pink-ish, not white. White noise carries equal energy per hertz, so most of
  // it sits in the top octaves and the band-pass leaks a hiss over whatever the
  // sweep is doing. A running sum over sqrt(i) tilts it towards 1/f, which is
  // what air moving past a microphone actually sounds like.
  const src = new Float64Array(n)
  let run = 0
  for (let i = 0; i < n; i++) {
    run += rnd()
    src[i] = run / Math.sqrt(i + 1)
  }
  let srcPeak = 0
  for (const v of src) if (Math.abs(v) > srcPeak) srcPeak = Math.abs(v)
  if (srcPeak > 0) for (let i = 0; i < n; i++) src[i] /= srcPeak
  const out = new Float64Array(n)
  let low = 0
  let band = 0
  let peak = 0
  const damp = 1 / q
  const ratio = n > 1 ? (f1 / f0) ** (1 / (n - 1)) : 1
  let f = f0
  for (let i = 0; i < n; i++) {
    // Never past the filter's own stable range, whatever a caller asks for.
    const fc = 2 * Math.sin((Math.PI * Math.min(f, SR * 0.45)) / SR)
    const high = src[i] - low - damp * band
    band += fc * high
    low += fc * band
    out[i] = band
    if (Math.abs(band) > peak) peak = Math.abs(band)
    f *= ratio
  }
  if (peak > 0) for (let i = 0; i < n; i++) out[i] /= peak
  return out
}

/** A tone gliding from `f0` to `f1`: the body of a hit. */
function glide(dur: number, f0: number, f1: number): Samples {
  const n = Math.round(SR * dur)
  const out = new Float64Array(n)
  const ratio = n > 1 ? (f1 / f0) ** (1 / (n - 1)) : 1
  let f = f0
  let phase = 0
  for (let i = 0; i < n; i++) {
    phase += (2 * Math.PI * f) / SR
    out[i] = Math.sin(phase)
    f *= ratio
  }
  return out
}

export const mul = (x: Samples, e: Samples): Samples => {
  const out = new Float64Array(x.length)
  for (let i = 0; i < x.length; i++) out[i] = x[i] * e[i]
  return out
}

/** `b` laid into `a` at `at` seconds, `a` being the longer. */
export function lay(a: Samples, b: Samples, at: number, gain = 1): Samples {
  const out = new Float64Array(a.length)
  out.set(a)
  const s = Math.round(SR * at)
  for (let i = 0; i < b.length && s + i < out.length; i++) out[s + i] += b[i] * gain
  return out
}

/** Mono 16-bit PCM. A WAV header is 44 bytes and needs no dependency. */
export function wav(samples: Samples, peak: number): Uint8Array {
  let max = 0
  for (const s of samples) if (Math.abs(s) > max) max = Math.abs(s)
  const scale = (max > 0 ? peak / max : 0) * 32767
  // 12 ms of fade at each end: a waveform that begins mid-cycle clicks, and a
  // click is exactly what a transition sound must not add.
  const edge = Math.max(1, Math.round(SR * 0.012))
  const n = samples.length
  const bytes = new Uint8Array(44 + n * 2)
  const view = new DataView(bytes.buffer)
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i))
  }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + n * 2, true)
  ascii(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, SR, true)
  view.setUint32(28, SR * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const fade = i < edge ? i / edge : i >= n - edge ? (n - i) / edge : 1
    const v = Math.max(-32768, Math.min(32767, Math.round(samples[i] * scale * fade)))
    view.setInt16(44 + i * 2, v, true)
  }
  return bytes
}

export const env = (dur: number, a: number, r: number, c?: number) =>
  envelope(Math.round(SR * dur), a, r, c)

/**
 * Each sound is drawn to match what the picture is doing, which is why they are
 * not one whoosh at eight pitches: a cut has no movement to follow, `zoom`
 * climbs, `flip` turns and then lands, `blinds` is slats rather than a sweep.
 */
const VOICES = {
  // No movement to match, so a soft hit: short, low, and the punchiest of the
  // eight, because an instant change is all there is to hear.
  cut: () => ({
    samples: lay(
      mul(glide(0.16, 180, 90), env(0.16, 0.005, 0.95, 3)),
      mul(sweep(0.16, 1200, 400, 2, 0x11a3), env(0.16, 0.002, 0.6, 4)),
      0,
      0.4,
    ),
    peak: 0.41,
  }),
  // A swell with no transient at all, and the quietest: a fade that announces
  // itself has stopped being a fade.
  fade: () => ({
    samples: mul(sweep(0.5, 400, 1100, 1.2, 0x22b4), env(0.5, 0.55, 0.45, 1.6)),
    peak: 0.28,
  }),
  slide: () => ({
    samples: mul(sweep(0.38, 300, 2600, 2, 0x33c5), env(0.38, 0.35, 0.6)),
    peak: 0.5,
  }),
  // Brighter and shorter than slide, matching an edge that travels faster.
  wipe: () => ({
    samples: mul(sweep(0.3, 700, 5200, 2, 0x44d6), env(0.3, 0.3, 0.65)),
    peak: 0.45,
  }),
  // Rising, and it keeps rising: the picture is still growing when it lands.
  zoom: () => ({
    samples: mul(sweep(0.42, 180, 3400, 2.6, 0x55e7), env(0.42, 0.5, 0.45)),
    peak: 0.5,
  }),
  // An opening circle: a swell, then a small click where it finishes opening.
  iris: () => ({
    samples: lay(
      mul(sweep(0.4, 500, 1800, 1.6, 0x66f8), env(0.4, 0.5, 0.45)),
      mul(glide(0.05, 2200, 900), env(0.05, 0.01, 0.9, 3)),
      0.33,
      0.5,
    ),
    peak: 0.4,
  }),
  // The longest of the eight, and the only two-part one, because the picture
  // itself is two moves: the turn, then the landing.
  flip: () => ({
    samples: lay(
      mul(sweep(0.55, 250, 3000, 2.2, 0x7709), env(0.55, 0.3, 0.5)),
      mul(glide(0.13, 200, 95), env(0.13, 0.004, 0.95, 3)),
      0.42,
      0.7,
    ),
    peak: 0.5,
  }),
  // Slats, so a run of ticks rather than a sweep, each quieter than the last.
  blinds: () => {
    let out: Samples = new Float64Array(Math.round(SR * 0.45))
    for (let k = 0; k < 6; k++) {
      const tick = mul(sweep(0.035, 2400, 1100, 3, 0x8810 + k), env(0.035, 0.02, 0.9, 3))
      out = lay(out, tick, 0.012 + k * 0.062, 1 - k * 0.12)
    }
    return { samples: out, peak: 0.42 }
  },
} satisfies Record<string, () => { samples: Samples; peak: number }>

/** The eight names, as a type: a misspelling is a compile error, not a silent miss. */
export type SfxName = keyof typeof VOICES

export const sfxNames = (): SfxName[] => Object.keys(VOICES) as SfxName[]

/**
 * Whether this build has a sound for a transition of that name.
 *
 * `Object.hasOwn`, not `in`: `in` walks the prototype chain, so `'__proto__'`
 * and `'toString'` both answered yes and were handed on to `sfxPath` as if
 * they named a sound.
 */
export const hasSfx = (name: string): name is SfxName => Object.hasOwn(VOICES, name)

/**
 * The sound for one transition, as a mono 48 kHz WAV.
 *
 * Synthesis is a few milliseconds and the result never changes, so it is cached
 * rather than recomputed for every cut in a lesson with ninety of them.
 */
const cache = new Map<SfxName, Uint8Array>()
export function sfxWav(name: SfxName): Uint8Array {
  const had = cache.get(name)
  if (had) return had
  const { samples, peak } = VOICES[name]()
  const made = wav(samples, peak)
  cache.set(name, made)
  return made
}

/**
 * Where a transition's sound is written inside the work folder.
 *
 * Deliberately not under `media/`. A project's own sounds must match
 * `^media/...`, so nothing a project can author will ever land on one of these
 * paths — which matters, because a file staged here is written from bytes this
 * build computed rather than read from the project. A project that happened to
 * name a sound `media/sfx/slide.wav` would otherwise have had it replaced by
 * the synthesised one, even with `sfx: false`.
 */
export const SFX_DIR = '.sfx/'
export const sfxPath = (name: SfxName) => `${SFX_DIR}${name}.wav`

/**
 * How loud each sits under the voice.
 *
 * A transition sound is punctuation, not an event: it marks the seam and gets
 * out of the way. These are deliberately low, and `fade` lowest of all.
 */
export const SFX_VOLUME: Record<SfxName, number> = {
  cut: 0.3,
  fade: 0.22,
  slide: 0.32,
  wipe: 0.32,
  zoom: 0.34,
  iris: 0.3,
  flip: 0.36,
  blinds: 0.3,
}
