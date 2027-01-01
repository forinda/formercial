/**
 * The editor block's keys, as arithmetic.
 *
 * The last clause of #94: "a scene can carry timed sounds, transitions get a
 * default whoosh for free, and the editor block ticks as it types." The first
 * two shipped in #140 and #141; this is the third.
 *
 * It is one file per block, not one sound per key. The audio graph taps each
 * sound into the mix with its own `adelay`, and a minute of typing is well
 * over a thousand keys: as separate taps that is an ffmpeg filter graph no
 * machine would thank us for. Laying the keys into a single track instead
 * costs one tap, however long the typing runs.
 *
 * What a key lands on is already decided elsewhere and is not guessed here:
 * `editorView` shows `floor(since * cps)` characters, so character `i` appears
 * at `i / cps` seconds. The sound is that same arithmetic, which is why it
 * stays in step with the picture at any `cps` and needs nothing stored.
 */
import { createHash } from 'node:crypto'
import type { Project } from '@/core/project/project'
import type { Timeline, TimelineSound } from '@/core/project/timeline'
// The block's own default, not a copy of it: the keys have to land where the
// characters land, and two constants that must agree will eventually not.
import { DEFAULT_CPS } from '@/player/blocks'
import { SFX_DIR, SR, type Samples, env, mul, noise, wav } from './sfx'

/**
 * How loud the keys sit under the voice.
 *
 * Lower than any transition sound. A whoosh is punctuation heard once a scene;
 * this runs continuously under someone talking, and anything you notice as a
 * sound rather than as texture is too loud.
 */
export const TYPING_VOLUME = 0.16

/**
 * The longest track worth building, in seconds.
 *
 * ponytail: `source` has no length limit in the schema, so a pathological
 * block could otherwise ask for an hour of audio at 48 kHz. Typing past this
 * point simply falls silent, which is a far better failure than a render that
 * appears to hang while it synthesises. Nothing real comes close: two minutes
 * at 20 characters a second is 2,400 characters of code on one screen.
 */
const MAX_SECONDS = 120

/**
 * One keystroke.
 *
 * Noise through a one-pole low-pass, which is the cheapest thing that sounds
 * like a key rather than like a tick: the cutoff is what separates the dull
 * thud of a space bar from the sharper letter keys, and a plain noise burst
 * with no filter at all is a hiss at every pitch at once.
 */
function key(dur: number, cut: number, seed: number): Samples {
  const n = Math.round(SR * dur)
  const rnd = noise(seed)
  const out = new Float64Array(n)
  const a = Math.exp((-2 * Math.PI * cut) / SR)
  let lp = 0
  for (let i = 0; i < n; i++) {
    lp = (1 - a) * rnd() + a * lp
    out[i] = lp
  }
  // Almost no attack and a long tail: a key is a transient, and an attack you
  // can hear reads as a drum hit rather than as plastic.
  return mul(out, env(dur, 0.005, 0.95, 2.2))
}

/** What a character sounds like. A space and a return are not letter keys. */
function voiceFor(ch: string): { dur: number; cut: number; gain: number } {
  if (ch === '\n') return { dur: 0.055, cut: 1100, gain: 1 }
  if (ch === ' ' || ch === '\t') return { dur: 0.032, cut: 1500, gain: 0.55 }
  return { dur: 0.022, cut: 2600, gain: 0.75 }
}

/**
 * The keys of one typed source, as a mono WAV.
 *
 * Every key is seeded from its own position, so no two in a row are identical
 * — a single sample repeated at an even rate reads as a machine, not a person
 * — while the whole track stays a pure function of the source and the speed.
 * Two renders of one project produce the same bytes.
 */
export function typingWav(source: string, cps: number): Uint8Array {
  const chars = [...source].slice(0, Math.max(0, Math.floor(MAX_SECONDS * cps)))
  // A little tail so the last key is not clipped by the end of the file.
  const seconds = chars.length / cps + 0.12
  const track: Samples = new Float64Array(Math.max(1, Math.round(SR * seconds)))
  // Mixed in place, not with `lay`. That copies the whole track per call,
  // which is fine for eight transition sounds and quadratic here: a thousand
  // keys over half a minute is a billion samples copied, seconds of work
  // added to every render. Measured at 70s for a long block before this.
  chars.forEach((ch, i) => {
    const { dur, cut, gain } = voiceFor(ch)
    const click = key(dur, cut, 0x1f35 + i * 2654435761)
    const from = Math.round(SR * (i / cps))
    for (let k = 0; k < click.length && from + k < track.length; k++)
      track[from + k] += click[k] * gain
  })
  return wav(track, 1)
}

/** Where a block's keys are staged. Content-addressed: the source decides it. */
export function typingPath(source: string, cps: number): string {
  const stamp = createHash('sha256').update(`${cps}\u0000${source}`).digest('hex').slice(0, 16)
  return `${SFX_DIR}type-${stamp}.wav`
}

type Typed = { path: string; source: string; cps: number }

/**
 * Every editor block that types, with where its keys go.
 *
 * Only `editor`. A `run` block types too, but through steps and tabs rather
 * than straight down one source, so its keystroke times are not `i / cps` and
 * would have to come from `runView`. Left for when someone wants it.
 */
function typedBlocks(project: Pick<Project, 'scenes'>): Map<string, (Typed & { at: number })[]> {
  const out = new Map<string, (Typed & { at: number })[]>()
  for (const scene of project.scenes) {
    if (scene.kind !== 'blocks') continue
    const found = scene.blocks
      .filter((b) => b.type === 'editor' && b.source.length > 0)
      .map((b) => {
        const block = b as Extract<typeof b, { type: 'editor' }>
        const cps = block.cps ?? DEFAULT_CPS
        return { path: typingPath(block.source, cps), source: block.source, cps, at: block.at ?? 0 }
      })
    if (found.length) out.set(scene.id, found)
  }
  return out
}

/**
 * Lay each editor block's keys into its scene.
 *
 * At the block's own `at`, which is where the typing starts, and scene-relative
 * like every other sound — so a scene that later moves or grows carries its
 * keys with it rather than leaving them behind at a fixed second.
 */
export function withTypingSfx(
  project: Pick<Project, 'sfx' | 'scenes'>,
  timeline: Timeline,
): Timeline {
  if (project.sfx === false) return timeline
  const byScene = typedBlocks(project)
  if (!byScene.size) return timeline
  return {
    ...timeline,
    scenes: timeline.scenes.map((at) => {
      const typed = byScene.get(at.id)
      if (!typed) return at
      const sounds: TimelineSound[] = typed.map((t) => ({
        file: t.path,
        at: t.at,
        volume: TYPING_VOLUME,
        pan: 0,
      }))
      // Added to what the scene asked for, never in place of it.
      return { ...at, sounds: [...(at.sounds ?? []), ...sounds] }
    }),
  }
}

/**
 * The typing tracks a render needs, each built once.
 *
 * Two scenes typing the same source at the same speed share a path, and so
 * share the file: the path is a hash of exactly the two things the audio
 * depends on.
 */
export function typingFilesFor(
  project: Pick<Project, 'sfx' | 'scenes'>,
): { path: string; bytes: Uint8Array }[] {
  if (project.sfx === false) return []
  const byPath = new Map<string, Typed>()
  for (const typed of typedBlocks(project).values())
    for (const t of typed) if (!byPath.has(t.path)) byPath.set(t.path, t)
  return [...byPath.values()].map((t) => ({ path: t.path, bytes: typingWav(t.source, t.cps) }))
}
