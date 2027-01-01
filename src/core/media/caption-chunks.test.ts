import { describe, expect, test } from 'vitest'
import { alignWords, captionChunks, estimateWords, withSpans, wordState } from './caption-chunks'

describe('captionChunks', () => {
  test('a short caption stays whole, for all its time', () => {
    expect(captionChunks('Hello there.', 3)).toMatchObject([
      { text: 'Hello there.', start: 0, end: 3 },
    ])
  })

  test('two sentences that fit together stay together', () => {
    const text = 'The first sentence is sufficiently long. OK.'
    expect(captionChunks(text, 4)).toMatchObject([{ text, start: 0, end: 4 }])
  })

  test('a word longer than the limit is broken to fit', () => {
    const pieces = captionChunks('x'.repeat(71), 4)
    expect(pieces.map((p) => p.text.length)).toEqual([70, 1])
  })

  test('splits a paragraph into short pieces, keeping every word in order', () => {
    const text =
      'It looks like hacking in a film, but it is nothing like that. See this? I typed one command, and a folder appeared, the same folder you would make by right-clicking.'
    const pieces = captionChunks(text, 10)
    expect(pieces[0].text).toBe('It looks like hacking in a film, but it is nothing like that.')
    expect(pieces.every((p) => p.text.length <= 70)).toBe(true)
    expect(pieces.map((p) => p.text).join(' ')).toBe(text)
  })

  test('a tall video can hold longer pieces', () => {
    const text = 'word '.repeat(30).trim()
    expect(captionChunks(text, 10, 84)[0].text.length).toBeGreaterThan(70)
    expect(captionChunks(text, 10, 84).every((p) => p.text.length <= 84)).toBe(true)
  })

  test('the pieces fill the time, end to end', () => {
    const text =
      'One sentence that is long enough to end a piece here. And then another one after it.'
    const pieces = captionChunks(text, 8)
    expect(pieces[0].start).toBe(0)
    expect(pieces.at(-1)!.end).toBe(8)
    for (let i = 1; i < pieces.length; i++) expect(pieces[i].start).toBe(pieces[i - 1].end)
  })

  test('with word times, pieces switch when their first word is said', () => {
    const text = 'One two three four. Five six seven eight.'
    const said = text
      .split(' ')
      .map((w, i) => ({ text: w.replace('.', ''), start: i, end: i + 0.8 }))
    const pieces = captionChunks(text, 9, 30, said)
    expect(pieces.map((p) => [p.text, p.start, p.end])).toEqual([
      ['One two three four.', 0, 4],
      ['Five six seven eight.', 4, 9],
    ])
    expect(pieces[1].words?.map((w) => w.start)).toEqual([4, 5, 6, 7])
  })
})

describe('alignWords', () => {
  test('matches words the voice said, spreads the rest between them', () => {
    const said = [
      { text: 'Run', start: 0, end: 0.4 },
      { text: 'S', start: 0.5, end: 0.6 },
      { text: 'Q', start: 0.7, end: 0.8 },
      { text: 'L', start: 0.9, end: 1 },
      { text: 'now', start: 1.2, end: 1.5 },
    ]
    const timed = alignWords(['Run', 'SQL', 'now.'], said, 2)
    expect(timed.map((w) => w.text)).toEqual(['Run', 'SQL', 'now.'])
    expect(timed[0].start).toBe(0)
    expect(timed[1].start).toBeCloseTo(0.4)
    expect(timed[1].end).toBeCloseTo(1.2)
    expect(timed[2].start).toBe(1.2)
  })

  test('words past the last match run to the end of the clip', () => {
    const timed = alignWords(['a', 'b', 'c'], [{ text: 'a', start: 0, end: 1 }], 3)
    expect(timed.map((w) => w.start)).toEqual([0, 1, 2])
  })
})

describe('word times for a voice that reports none', () => {
  test('every piece carries them, so a recording lights word by word too', () => {
    // Before this, a recording left `words` undefined and nothing lit at all:
    // the scene showed the whole piece while the rest of the video lit.
    const text =
      'It looks like hacking in a film, but it is nothing like that. See this? I typed one command, and a folder appeared.'
    for (const piece of captionChunks(text, 10)) {
      expect(piece.words, piece.text).toBeDefined()
      expect(piece.words?.map((w) => w.text).join(' ')).toBe(piece.text)
    }
  })

  test('they run in order and stay inside their own piece', () => {
    // Estimates drift. Keeping each piece's words inside it means the drift
    // cannot accumulate across a caption: every piece starts on the clock.
    for (const piece of captionChunks('word '.repeat(40).trim(), 12)) {
      const words = piece.words ?? []
      expect(words[0].start).toBeCloseTo(piece.start, 6)
      expect(words.at(-1)?.end).toBeCloseTo(piece.end, 6)
      for (let i = 1; i < words.length; i++) expect(words[i].start).toBeCloseTo(words[i - 1].end, 6)
    }
  })

  test('a longer word is given longer, but not in proportion to its letters', () => {
    // Every word costs something to say before its letters do, so the share is
    // length plus a constant. Without the constant "a" gets a ninth of what
    // "impossible" gets, which no one says.
    const [a, long] = estimateWords(['a', 'impossible'], 0, 1)
    const span = (w: { start: number; end: number }) => w.end - w.start
    expect(span(long)).toBeGreaterThan(span(a))
    expect(span(long) / span(a)).toBeLessThan(4)
    expect(span(a) + span(long)).toBeCloseTo(1, 6)
  })

  test('the voice’s own times win wherever it gives them', () => {
    // The estimate is a floor, never a ceiling: a real aligner replaces it.
    const said = [
      { text: 'Hello', start: 0.5, end: 0.9 },
      { text: 'there', start: 1.4, end: 1.9 },
    ]
    const [piece] = captionChunks('Hello there', 3, 70, said)
    expect(piece.words?.[0]).toMatchObject({ start: 0.5, end: 0.9 })
    expect(piece.words?.[1]).toMatchObject({ start: 1.4, end: 1.9 })
  })
})

describe('what is lit while a word is said', () => {
  const word = { text: 'two', start: 0.889, end: 1.778 }

  test('a word holds through the gap before the next one', () => {
    // A synthetic voice leaves 13 to 52 milliseconds between words; a
    // highlight that went dark in each would blink through every caption.
    expect(wordState(word, 1.8, 1.79)).toBe('on')
  })

  test('a word does not hold across a pause', () => {
    // It used to: the word was lit until the next one started, so the last
    // word before a three-second pause stayed lit for the whole pause, which
    // is the thing measured word times were added to stop.
    expect(wordState(word, 5, 2.5)).toBe('said')
    expect(wordState(word, 5, 4.4)).toBe('said')
  })

  test('a word is still lit for its own span', () => {
    expect(wordState(word, 5, 1.0)).toBe('on')
    expect(wordState(word, 5, 0.5)).toBe('coming')
  })
})

describe('a word with nothing behind it to take room from', () => {
  test('it takes room off the word after instead', () => {
    // At the very start of a clip there is nothing in front to borrow, so
    // without this the word stays at zero seconds long and never lights.
    const words = withSpans(
      [
        { text: 'first', start: 0, end: 0 },
        { text: 'half', start: 0, end: 0.1 },
        { text: 'of', start: 0.1, end: 0.3 },
      ],
      { from: 0, to: 1 },
    )
    for (const w of words) expect([w.text, w.end > w.start]).toEqual([w.text, true])
    expect(words[0].start).toBe(0)
    // Neither is pushed outside the clip, and they stay in order.
    for (let i = 1; i < words.length; i++)
      expect([i, words[i].start >= words[i - 1].start]).toEqual([i, true])
  })
})
