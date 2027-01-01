import { describe, expect, test } from 'vitest'
import type { Word } from '@/core/project/timeline'
import { shiftInto, timesFromHeard } from './aligner'

const heard = (...pairs: [string, number, number][]): Word[] =>
  pairs.map(([text, start, end]) => ({ text, start, end }))

describe('timing the script from what was heard', () => {
  test('a clean match gives every word the time it was said', () => {
    const words = timesFromHeard(
      ['the', 'quick', 'brown', 'fox'],
      heard(['The', 0, 0.3], ['quick', 0.3, 0.5], ['brown', 0.5, 0.8], ['fox', 0.8, 1]),
    )!
    expect(words.map((w) => [w.text, w.start])).toEqual([
      ['the', 0],
      ['quick', 0.3],
      ['brown', 0.5],
      ['fox', 0.8],
    ])
  })

  test('punctuation and case are not a mismatch', () => {
    const words = timesFromHeard(
      ['Hello,', 'world!'],
      heard([' hello', 0, 0.4], [' World.', 0.4, 0.9]),
    )!
    // The script's spelling is kept: it is what the caption shows, and a
    // recogniser's guess at a word is not something to put on screen.
    expect(words.map((w) => w.text)).toEqual(['Hello,', 'world!'])
    expect(words[1].start).toBe(0.4)
  })

  test('a word the recogniser missed is placed between the two it found', () => {
    const words = timesFromHeard(
      ['one', 'two', 'three', 'four'],
      heard(['one', 0, 1], ['four', 3, 4]),
    )
    // Only two of four matched, which is under the floor: see below. Given
    // more to go on it interpolates instead.
    expect(words).toBeUndefined()
    const better = timesFromHeard(
      ['one', 'two', 'three', 'four', 'five'],
      heard(['one', 0, 1], ['three', 2, 2.5], ['four', 3, 3.5], ['five', 4, 5]),
    )!
    expect(better[1].text).toBe('two')
    expect(better[1].start).toBeGreaterThanOrEqual(1)
    expect(better[1].end).toBeLessThanOrEqual(2)
  })

  test('a recording of something else is refused rather than timed', () => {
    // Its times would be worse than not aligning at all, and the caller falls
    // back to placing the words by where the speech is.
    expect(
      timesFromHeard(
        ['the', 'quick', 'brown', 'fox', 'jumps'],
        heard(['completely', 0, 1], ['different', 1, 2], ['words', 2, 3]),
      ),
    ).toBeUndefined()
  })

  test('an empty script is no words, not a failure', () => {
    expect(timesFromHeard([], heard(['anything', 0, 1]))).toEqual([])
  })

  test('words come back in order and never go backwards', () => {
    const words = timesFromHeard(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      heard(['a', 0, 0.2], ['c', 0.6, 0.8], ['f', 1.8, 2]),
    )!
    for (let i = 1; i < words.length; i++)
      expect([i, words[i].start >= words[i - 1].start - 1e-6]).toEqual([i, true])
  })

  test('a word given no length is given one', () => {
    // faster-whisper reported "First" as 0.62 to 0.62, with the next word also
    // starting at 0.62. A caption lights a word for the span between its two
    // times, so that word never lights at all.
    const words = timesFromHeard(
      ['first', 'half', 'of', 'it'],
      heard(['First', 0.62, 0.62], ['half', 0.62, 0.72], ['of', 0.72, 0.9], ['it', 0.9, 1.1]),
    )!
    expect(words[0].end - words[0].start).toBeGreaterThanOrEqual(0.079)
    // It takes the room before it, since the word after starts where it did.
    expect(words[0].end).toBeCloseTo(0.62, 3)
    expect(words[1].start).toBeCloseTo(0.62, 3)
  })
})

describe('putting the times where the timeline counts from', () => {
  test('the trim comes off the front', () => {
    // The aligner timed the file; the timeline counts a recording from where
    // its speech begins, which is what the trim took off.
    const words = shiftInto(heard(['one', 0.62, 0.9], ['two', 0.9, 1.4]), 0.28, 6.5)
    expect(words[0].start).toBeCloseTo(0.34, 3)
    expect(words[1].end).toBeCloseTo(1.12, 3)
  })

  test('nothing lands outside the clip', () => {
    const words = shiftInto(heard(['early', 0.1, 0.2], ['late', 9, 12]), 0.5, 5)
    for (const w of words) {
      expect([w.text, w.start >= 0 && w.start <= 5]).toEqual([w.text, true])
      expect([w.text, w.end >= 0 && w.end <= 5]).toEqual([w.text, true])
    }
  })
})

describe('words the clip edges would otherwise swallow', () => {
  test('a word the recogniser missed at either end still lights', () => {
    // Reported on #275: the interpolation is bounded by the first and last
    // words that matched, so a script word before the first match or after the
    // last had nowhere to go and came back with no span at all.
    const words = timesFromHeard(
      ['intro', 'one', 'two', 'three', 'four', 'outro'],
      heard(['one', 1, 1.3], ['two', 1.3, 1.6], ['three', 1.6, 2], ['four', 2, 2.4]),
    )!
    expect(words.map((w) => w.text)).toEqual(['intro', 'one', 'two', 'three', 'four', 'outro'])
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
  })

  test('a word outside the trim is kept at the edge, not collapsed onto it', () => {
    // The aligner times the whole file and the clip starts where the silence
    // detector says the speech does; the two disagree by a few milliseconds.
    // Clamping alone turned such a word into a point, which never lights.
    const words = shiftInto(heard(['early', 0.1, 0.3], ['mid', 0.5, 0.8], ['late', 4.5, 6]), 0.4, 3)
    for (const w of words) {
      expect([w.text, w.end > w.start]).toEqual([w.text, true])
      expect([w.text, w.start >= 0 && w.end <= 3]).toEqual([w.text, true])
    }
  })
})

describe('stretches the recogniser did not hear at all', () => {
  const heard3 = heard(['the', 2, 2.3], ['quick', 2.3, 2.6], ['fox', 2.6, 2.9])

  test('several words before the first match are spread over the audio before it', () => {
    // Giving each word a minimum span does not rescue this on its own: the
    // first word takes the room before the match and the second has nowhere
    // left, so it came back at 2.000-2.000 and never lit. Three of them left
    // two such words.
    const words = timesFromHeard(['oh', 'well', 'the', 'quick', 'fox'], heard3, 3.5)!
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
    expect(words[0].start).toBeCloseTo(0, 3)
    expect(words[1].end).toBeCloseTo(2, 3)
  })

  test('several words after the last match are spread over the audio after it', () => {
    const words = timesFromHeard(['the', 'quick', 'fox', 'jumps', 'over'], heard3, 3.5)!
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
    expect(words.at(-1)!.end).toBeCloseTo(3.5, 3)
    // And the last word it did hear keeps its own time, rather than being cut
    // short to make room for them.
    expect(words[2].end).toBeCloseTo(2.9, 3)
  })

  test('a longer stretch is still shared out evenly', () => {
    const words = timesFromHeard(['a', 'b', 'c', 'the', 'quick', 'fox'], heard3, 3.5)!
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
    expect(words[2].end).toBeCloseTo(2, 3)
  })
})

describe('a first word the clip starts on top of', () => {
  test('it survives the trim instead of collapsing back onto zero', () => {
    // The recogniser can give the first word no length and start the second
    // at the same instant. The repair gave the first word room in front of
    // the clip — the only free room there was — and clamping to the clip then
    // put it straight back to 0.000-0.000, invisible, and cached that way.
    const words = shiftInto(
      timesFromHeard(
        ['first', 'half', 'of'],
        heard(['first', 0, 0], ['half', 0, 0.1], ['of', 0.1, 0.3]),
        1,
      )!,
      0,
      1,
    )
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
    expect(words[0].start).toBe(0)
  })

  test('the same when the trim starts exactly on the first word', () => {
    const words = shiftInto(
      timesFromHeard(
        ['first', 'half', 'of', 'it'],
        heard(['First', 0.62, 0.62], ['half', 0.62, 0.72], ['of', 0.72, 0.9], ['it', 0.9, 1.1]),
        1.5,
      )!,
      0.62,
      1,
    )
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
  })
})
