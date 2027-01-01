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
import { withSpans } from '@/core/media/caption-chunks'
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
export function timesFromHeard(
  script: string[],
  heard: Word[],
  /** How long the audio is, so words past the last one heard have somewhere to go. */
  seconds?: number,
): Word[] | undefined {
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
    // At the two ends, the bound is the audio itself, not the first or last
    // word that matched. Using those gave a stretch before the first match
    // both bounds at once — every word in it zero seconds long, and a word
    // with no span never lights. Giving each a minimum afterwards does not
    // rescue it either: one word can take the room before the match, and the
    // second has nowhere left to go. The recogniser heard nothing there, but
    // the script says words were said, so they were said in the audio either
    // side of what it did hear.
    const from = at > 0 ? out[at - 1].end : 0
    const until = to < script.length ? out[to].start : (seconds ?? last.end)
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
  // after it also starting at 0.62. withSpans gives it room to be seen in.
  return withSpans(out)
}

/**
 * The same times, measured from `from` and kept inside a clip `seconds` long.
 *
 * A word can fall outside the clip: the aligner times the whole file, while
 * the clip starts where the silence detector says the speech does, and the two
 * do not always agree to the millisecond. Clamping alone turned such a word
 * into a point — start and end the same — and a word with no span never
 * lights, so the clip's edge keeps the word rather than swallowing it.
 */
export function shiftInto(words: Word[], from: number, seconds: number): Word[] {
  const clamp = (t: number) => Math.max(0, Math.min(seconds, Number((t - from).toFixed(3))))
  return withSpans(
    words.map((w) => ({ text: w.text, start: clamp(w.start), end: clamp(w.end) })),
    { from: 0, to: seconds },
  )
}
