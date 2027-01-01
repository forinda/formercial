import { describe, expect, test } from 'vitest'
import { momentsOf, MOST_FRAMES } from './use-cases/preview-frames.use-case'

const timeline = {
  total: 30,
  scenes: [
    { id: 'intro', start: 0, length: 6 },
    { id: 'body', start: 6, length: 18 },
    { id: 'outro', start: 24, length: 6 },
  ],
}

describe('which moment a preview draws', () => {
  test('the middle of the video when nothing says otherwise', () => {
    // Not frame zero: every scene opens on a block or two mid-fade, which is
    // the one moment nobody needs to see.
    expect(momentsOf({}, timeline)).toEqual([15])
  })

  test('a second, when one is given', () => {
    expect(momentsOf({ at: 7.25 }, timeline)).toEqual([7.25])
  })

  test('kept inside the video', () => {
    expect(momentsOf({ at: 900 }, timeline)).toEqual([30])
    expect(momentsOf({ at: -5 }, timeline)).toEqual([0])
  })

  test('the middle of a scene, by name', () => {
    expect(momentsOf({ scene: 'body' }, timeline)).toEqual([15])
    expect(momentsOf({ scene: 'outro' }, timeline)).toEqual([27])
  })

  test('a scene nobody has falls back rather than failing', () => {
    expect(momentsOf({ scene: 'gone' }, timeline)).toEqual([15])
  })

  test('a strip is spread across the video, inside its ends', () => {
    const strip = momentsOf({ count: 4 }, timeline)
    expect(strip).toEqual([3.75, 11.25, 18.75, 26.25])
    expect(strip[0]).toBeGreaterThan(0)
    expect(strip[strip.length - 1]).toBeLessThan(timeline.total)
  })

  test('and a strip is a contact sheet, not a render', () => {
    expect(momentsOf({ count: 500 }, timeline)).toHaveLength(MOST_FRAMES)
    expect(momentsOf({ count: 0 }, timeline)).toHaveLength(1)
  })
})
