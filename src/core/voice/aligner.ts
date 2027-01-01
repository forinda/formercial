/**
 * Word times for audio that already exists.
 *
 * The third bullet of #159, and the accurate half of #144. A `VoiceProvider`
 * reports word times for speech it synthesised — `speak()` returns them and
 * edge-tts fills them in — but a recording arrives with none, because a
 * microphone does not say when each word was spoken.
 *
 * An aligner is the other direction: here is a file and here is what was said
 * in it, tell me when each word happens. It is a separate registry and not a
 * wider `VoiceProvider` because the two have nothing in common but the word
 * "voice": a provider that can speak usually cannot align, and an aligner
 * cannot speak at all.
 */
import type { Word } from '@/core/project/timeline'
import type { Check } from './provider'

export interface Aligner {
  name: string
  check(): Promise<Check>
  /**
   * When each word of `text` is said in `file`.
   *
   * `undefined` when this recording cannot be aligned — too quiet, nothing
   * recognised, a language the model does not have. That is not a failure:
   * the caller falls back to placing the words by where the speech is, which
   * is what happens with no aligner installed at all. Throwing would fail a
   * render over a caption detail.
   */
  align(file: string, text: string): Promise<Word[] | undefined>
}

/**
 * The shortest a word may be lit for, in seconds.
 *
 * Short enough to stay out of the way of real timings — a fast word is about
 * a tenth of a second — and long enough to be seen at 30 frames a second.
 */
const LEAST = 0.08

const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']/gu, '')
    .trim()

/**
 * Longest common subsequence of two word lists, as index pairs.
 *
 * Small and quadratic on purpose: a scene's spoken line is a sentence or two,
 * so this is a few thousand cells at worst. A scene long enough to matter
 * would be too long to say.
 */
function common(a: string[], b: string[]): [number, number][] {
  const n = a.length
  const m = b.length
  const grid: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      grid[i][j] = a[i] === b[j] ? grid[i + 1][j + 1] + 1 : Math.max(grid[i + 1][j], grid[i][j + 1])
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j])
      i++
      j++
    } else if (grid[i + 1][j] >= grid[i][j + 1]) i++
    else j++
  }
  return pairs
}

/**
 * The script's words, timed from what the recogniser heard.
 *
 * The script is the truth: it is what the caption puts on screen, and a
 * recogniser's guess at a word is not something to show anyone. So the
 * recognised words are used only for their times, matched onto the script by
 * longest common subsequence.
 *
 * A word the recogniser missed, or heard as something else, has no time of its
 * own. Those are spread evenly through the gap between the two matched words
 * around them — a short interpolation between two known points, which is a
 * far smaller guess than timing the whole line.
 */
export function timesFromHeard(script: string[], heard: Word[]): Word[] | undefined {
  if (!script.length) return []
  const pairs = common(
    script.map(norm),
    heard.map((w) => norm(w.text)),
  )
  // Almost nothing matched: a recording of something else, or a language the
  // model does not have. Its times would be worse than not aligning at all.
  if (pairs.length < Math.min(3, script.length) || pairs.length < script.length * 0.4)
    return undefined

  const known = new Map(pairs.map(([s, h]) => [s, heard[h]]))
  const out: Word[] = new Array(script.length)
  const first = known.get(pairs[0][0])!
  const last = known.get(pairs[pairs.length - 1][0])!
  for (const [i] of pairs)
    out[i] = { text: script[i], start: known.get(i)!.start, end: known.get(i)!.end }

  // Run through the unmatched stretches, each bounded by a word that is known
  // (or by the start and end of the speech, at the two ends).
  let at = 0
  while (at < script.length) {
    if (out[at]) {
      at++
      continue
    }
    let to = at
    while (to < script.length && !out[to]) to++
    const from = at > 0 ? out[at - 1].end : first.start
    const until = to < script.length ? out[to].start : last.end
    const span = Math.max(0, until - from)
    const each = span / (to - at)
    for (let k = at; k < to; k++)
      out[k] = {
        text: script[k],
        start: Number((from + each * (k - at)).toFixed(3)),
        end: Number((from + each * (k - at + 1)).toFixed(3)),
      }
    at = to
  }
  // A recogniser sometimes gives a word no length at all, most often the
  // first one: faster-whisper reported "First" as 0.62 to 0.62, with the word
  // after it also starting at 0.62. A caption lights a word for the span
  // between its two times, so a word with no span never lights.
  //
  // Room after it first, up to where the next word starts, since that is the
  // direction a word actually runs. When there is none — which is exactly the
  // case above, the next word starting where this one did — take it from
  // before instead, down to the end of the word before.
  for (let i = 0; i < out.length; i++) {
    const { text, start, end } = out[i]
    if (end - start >= LEAST) continue
    const nextStart = out[i + 1]?.start ?? Infinity
    const grown = Math.min(Math.max(end, start + LEAST), nextStart)
    const from =
      grown - start >= LEAST ? start : Math.max(i > 0 ? out[i - 1].end : -Infinity, grown - LEAST)
    out[i] = { text, start: Number(from.toFixed(3)), end: Number(grown.toFixed(3)) }
  }
  return out
}

/** The same times, measured from `from` and kept inside a clip `seconds` long. */
export function shiftInto(words: Word[], from: number, seconds: number): Word[] {
  const clamp = (t: number) => Math.max(0, Math.min(seconds, Number((t - from).toFixed(3))))
  return words.map((w) => ({ text: w.text, start: clamp(w.start), end: clamp(w.end) }))
}
