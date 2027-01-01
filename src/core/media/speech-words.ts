/**
 * Word times for a recording, from where the speech actually is.
 *
 * Part of #144. A recording has no word times of its own — the synthetic voice
 * reports them, a microphone does not — so captions fell back to spreading the
 * words evenly by length across the clip. That is fine for a line said
 * straight through and wrong the moment anyone pauses: every word after the
 * pause is early, and the caption lights a word that has not been said yet.
 *
 * This is not forced alignment and does not pretend to be. It knows only where
 * the speech is and where the silence is, which ffmpeg already measured for
 * the trim, and it spreads the words across the speech and not across the
 * pauses. A word still lands by its length within a run; what changes is that
 * a two-second breath no longer has four words said into it.
 *
 * With a real aligner installed the times come from the audio instead, and
 * none of this runs.
 */
import type { Word } from '@/core/project/timeline'
import { withSpans } from './caption-chunks'

/**
 * The least of a word's share a run must still have for the word to start in
 * it. Below this the word belongs to the next run instead.
 */
const MIN_ROOM = 0.4

/** A stretch of the recording with speech in it. */
export type Run = { start: number; end: number }

/**
 * The speech between the silences, from one silencedetect log.
 *
 * The same log the trim is read from, so this costs no second pass over the
 * audio. ffmpeg reports the silences; the speech is what is left.
 */
export function readSpeechRuns(log: string, seconds: number): Run[] {
  const starts = [...log.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]))
  const ends = [...log.matchAll(/silence_end:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]))
  const runs: Run[] = []
  let at = 0
  starts.forEach((silenceStart, i) => {
    const from = Math.max(0, Math.min(silenceStart, seconds))
    if (from > at) runs.push({ start: at, end: from })
    // A silence ffmpeg left open runs to the end of the file, so there is no
    // speech after it.
    at = Math.min(ends[i] ?? seconds, seconds)
  })
  if (at < seconds) runs.push({ start: at, end: seconds })
  return runs.filter((r) => r.end > r.start)
}

/** What `runs` covers, kept inside `from`..`to` and measured from `from`. */
function within(runs: Run[], from: number, to: number): Run[] {
  return runs
    .map((r) => ({ start: Math.max(r.start, from) - from, end: Math.min(r.end, to) - from }))
    .filter((r) => r.end > r.start)
}

/**
 * Lay the words across the speech, skipping the pauses.
 *
 * Each word still takes time in proportion to its length — inside a single run
 * that is as good a guess as there is without listening to the audio — but the
 * clock only advances through speech. A word never starts inside a silence,
 * and a pause is time no word is charged for.
 *
 * `from` and `to` are the trimmed clip's bounds in the file; the times come
 * back relative to `from`, which is what the timeline counts from.
 */
export function spreadOverSpeech(
  words: string[],
  runs: Run[],
  from: number,
  to: number,
): Word[] | undefined {
  if (!words.length) return []
  const speech = within(runs, from, to)
  const total = speech.reduce((sum, r) => sum + (r.end - r.start), 0)
  // Nothing measurable to spread across: a take that is silent throughout, or
  // one whose silences were never detected. The caller's own estimate is no
  // worse than anything this could invent.
  if (!(total > 0) || speech.length === 0) return undefined
  const weight = (w: string) => w.length + 3
  const weights = words.map(weight)
  const all = weights.reduce((sum, w) => sum + w, 0) || 1

  let run = 0
  let at = speech[0].start
  /** Move the clock on by `want` seconds of speech, stepping over silences. */
  const advance = (want: number) => {
    let left = want
    while (left > 1e-9 && run < speech.length) {
      const room = speech[run].end - at
      if (room > left) {
        at += left
        left = 0
      } else {
        left -= room
        run += 1
        if (run < speech.length) at = speech[run].start
        else at = speech[speech.length - 1].end
      }
    }
  }
  // Spreading by length can run out of speech: a long word takes more than its
  // run has left and the word after it is left with nothing, so every word is
  // given a span it can be seen in afterwards.
  return withSpans(
    words.map((text, i) => {
      const share = (total * weights[i]) / all
      // A word never begins in a pause, and it does not begin on the last
      // sliver of a run either. The split between runs falls where the weights
      // happen to land, so the word that straddles it would otherwise be given
      // a few hundredths of a second before the speech stops — lit, in the
      // caption, a whole pause before it is said. Under this much room it
      // belongs to the run after the pause.
      const room = run < speech.length ? speech[run].end - at : 0
      if (run + 1 < speech.length && room < share * MIN_ROOM) {
        run += 1
        at = speech[run].start
      }
      const start = at
      const opened = run
      advance(share)
      // A word whose share runs past the end of its run is not still being said
      // across the pause: it ends where the speech does. The clock has already
      // moved on to the next run, so the word after it opens there.
      const end = run === opened ? at : speech[opened].end
      return { text, start: Number(start.toFixed(3)), end: Number(end.toFixed(3)) }
    }),
    { from: 0, to: Number((to - from).toFixed(3)) },
  )
}
