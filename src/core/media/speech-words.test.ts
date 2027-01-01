import { describe, expect, test } from 'vitest'
import { type Run, readSpeechRuns, spreadOverSpeech } from './speech-words'

/** A silencedetect log as ffmpeg writes one. */
const log = (...pairs: [number, number | null][]) =>
  pairs
    .map(([start, end]) =>
      end === null
        ? `[silencedetect @ 0x1] silence_start: ${start}`
        : `[silencedetect @ 0x1] silence_start: ${start}\n[silencedetect @ 0x1] silence_end: ${end} | silence_duration: ${end - start}`,
    )
    .join('\n')

describe('reading the speech out of a silence log', () => {
  test('silence at each end leaves the middle', () => {
    expect(readSpeechRuns(log([0, 0.5], [7.2, null]), 8)).toEqual([{ start: 0.5, end: 7.2 }])
  })

  test('a pause in the middle splits it in two', () => {
    expect(readSpeechRuns(log([3, 4.5]), 8)).toEqual([
      { start: 0, end: 3 },
      { start: 4.5, end: 8 },
    ])
  })

  test('a recording with no silence at all is one run', () => {
    expect(readSpeechRuns('', 8)).toEqual([{ start: 0, end: 8 }])
  })

  test('a silence closed at the very end is not speech', () => {
    expect(readSpeechRuns(log([6, 8]), 8)).toEqual([{ start: 0, end: 6 }])
  })
})

describe('laying words over the speech', () => {
  const runs: Run[] = [
    { start: 0, end: 2 },
    { start: 5, end: 7 },
  ]

  test('no word is said during a pause', () => {
    // The whole point. Evenly spread, half these words land in the three-second
    // gap, and the caption lights each of them before it is spoken.
    const words = spreadOverSpeech(['one', 'two', 'three', 'four'], runs, 0, 7)!
    for (const w of words) {
      const inSpeech = runs.some((r) => w.start >= r.start - 1e-6 && w.start <= r.end + 1e-6)
      expect([w.text, inSpeech]).toEqual([w.text, true])
    }
  })

  test('words run in order and do not overlap', () => {
    const words = spreadOverSpeech(['a', 'bb', 'ccc', 'dddd', 'e'], runs, 0, 7)!
    for (let i = 1; i < words.length; i++)
      expect([i, words[i].start >= words[i - 1].start - 1e-6]).toEqual([i, true])
  })

  test('the words cover the speech and stop at its end', () => {
    const words = spreadOverSpeech(['one', 'two', 'three', 'four'], runs, 0, 7)!
    expect(words[0].start).toBeCloseTo(0, 3)
    expect(words.at(-1)!.end).toBeLessThanOrEqual(7.001)
    expect(words.at(-1)!.end).toBeGreaterThan(6.5)
  })

  test('times are measured from the trim, not from the file', () => {
    // The timeline counts a recording from where its speech begins, so a take
    // with two seconds of dead air at the front must not report its first word
    // at two seconds.
    const late: Run[] = [{ start: 2, end: 6 }]
    const words = spreadOverSpeech(['one', 'two'], late, 2, 6)!
    expect(words[0].start).toBeCloseTo(0, 3)
    expect(words.at(-1)!.end).toBeCloseTo(4, 2)
  })

  test('a longer word is given longer', () => {
    const [short, long] = spreadOverSpeech(['a', 'encyclopaedia'], [{ start: 0, end: 4 }], 0, 4)!
    expect(long.end - long.start).toBeGreaterThan(short.end - short.start)
  })

  test('one run behaves exactly like the even spread it replaces', () => {
    // No pauses means nothing to skip, so this must not move anything: a clip
    // said straight through should sound the same as it did before.
    const words = spreadOverSpeech(['one', 'two', 'three'], [{ start: 0, end: 6 }], 0, 6)!
    const weight = (w: string) => w.length + 3
    const all = ['one', 'two', 'three'].reduce((s, w) => s + weight(w), 0)
    let at = 0
    for (const w of words) {
      expect([w.text, Math.abs(w.start - at) < 0.01]).toEqual([w.text, true])
      at += (6 * weight(w.text)) / all
    }
  })

  test('a take with no measurable speech says so rather than inventing times', () => {
    expect(spreadOverSpeech(['one', 'two'], [], 0, 5)).toBeUndefined()
    expect(spreadOverSpeech(['one'], [{ start: 0, end: 0 }], 0, 5)).toBeUndefined()
  })

  test('no words is no times, not a failure', () => {
    expect(spreadOverSpeech([], runs, 0, 7)).toEqual([])
  })

  test('more words than speech still lands them all in order', () => {
    const many = Array.from({ length: 200 }, (_, i) => `w${i}`)
    const words = spreadOverSpeech(many, [{ start: 0, end: 1 }], 0, 1)!
    expect(words).toHaveLength(200)
    expect(words[0].start).toBeCloseTo(0, 3)
    expect(words.at(-1)!.end).toBeLessThanOrEqual(1.001)
  })
})

describe('a word that straddles a pause', () => {
  const runs: Run[] = [
    { start: 0, end: 2 },
    { start: 5, end: 7 },
  ]

  test('it ends where the speech does, not across the silence', () => {
    // Before this, the word whose share happened to span the gap was lit for
    // the whole pause — three seconds of a caption highlighting a word nobody
    // is saying.
    const words = spreadOverSpeech(['one', 'two', 'three', 'four'], runs, 0, 7)!
    for (const w of words) {
      const run = runs.find((r) => w.start >= r.start - 1e-6 && w.start <= r.end + 1e-6)!
      expect([w.text, w.end <= run.end + 1e-6]).toEqual([w.text, true])
    }
  })

  test('no word is lit while nobody is speaking', () => {
    const words = spreadOverSpeech(['one', 'two', 'three', 'four'], runs, 0, 7)!
    // 3.5s is in the middle of the pause.
    expect(words.some((w) => w.start <= 3.5 && w.end >= 3.5)).toBe(false)
  })
})

describe('the word that falls on the join', () => {
  test('it starts after the pause, not on the last sliver before it', () => {
    // The weights decide where the split lands, and it rarely lands exactly on
    // a run boundary. Without this the straddling word opens with a few
    // hundredths of a second left in the first run — lit a whole pause before
    // anyone says it. Measured on a real recording: the word moved from 1.38s,
    // where the speech had already stopped, to 4.48s, where it is said.
    const runs: Run[] = [
      { start: 0, end: 1.4 },
      { start: 4.48, end: 6.52 },
    ]
    const words = spreadOverSpeech(
      'First half of the sentence And the second half after a long pause'.split(' '),
      runs,
      0,
      6.52,
    )
    const and = words!.find((w) => w.text === 'And')!
    expect(and.start).toBeGreaterThan(4)
    expect(and.end - and.start).toBeGreaterThan(0.1)
  })
})

describe('a word with room to open but not to finish', () => {
  // Between the two rules: the run has more than MIN_ROOM of the word's share,
  // so the word opens there, but not enough to hold all of it. Without the
  // clamp its end runs into the next run and the word is lit across the pause.
  const runs: Run[] = [
    { start: 0, end: 1 },
    { start: 5, end: 7 },
  ]

  test('it ends with the speech, not in the next run', () => {
    const words = spreadOverSpeech(['aaaa', 'bbbb'], runs, 0, 7)!
    expect(words[0].start).toBeCloseTo(0, 3)
    expect(words[0].end).toBeCloseTo(1, 3)
    expect(words[1].start).toBeGreaterThanOrEqual(5)
  })
})

describe('when a long word eats the speech the words after it need', () => {
  test('the word after it still gets a span it can be seen in', () => {
    // Reported on #275: a long word takes more than its run has left, and the
    // word after it was left sitting on the end of the clip at 1.6 to 1.6 —
    // lit for no time at all, so never lit. The long word gives some back.
    const words = spreadOverSpeech(
      ['a', 'encyclopaedia', 'a'],
      [
        { start: 0, end: 0.4 },
        { start: 1, end: 1.6 },
      ],
      0,
      1.6,
    )!
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
    expect(words.at(-1)!.end).toBeCloseTo(1.6, 3)
    // The room it gets comes off the long word, which has plenty: without
    // that the two overlap and both are lit at once.
    for (let i = 1; i < words.length; i++)
      expect([i, words[i].start >= words[i - 1].end - 1e-6]).toEqual([i, true])
  })

  test('a word is never grown outside the clip to manage it', () => {
    // 200 words across one second cannot all be shown for a visible span, and
    // stretching them to one each used to push the first before the clip
    // started and the last past its end.
    const many = Array.from({ length: 200 }, (_, i) => `w${i}`)
    const words = spreadOverSpeech(many, [{ start: 0, end: 1 }], 0, 1)!
    expect(words[0].start).toBeGreaterThanOrEqual(0)
    expect(words.at(-1)!.end).toBeLessThanOrEqual(1.001)
    for (let i = 0; i < words.length; i++) {
      // Not even briefly inverted: growing a word that has nowhere to grow
      // into used to hand back a start later than its own end.
      expect([i, words[i].end >= words[i].start]).toEqual([i, true])
      if (i) expect([i, words[i].start >= words[i - 1].start - 1e-6]).toEqual([i, true])
    }
  })
})
