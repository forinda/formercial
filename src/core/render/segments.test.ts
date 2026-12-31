import { describe, expect, test } from 'vitest'
import { segmentCount } from './chromium-ffmpeg'

describe('how many browsers draw a render', () => {
  const noEnv = <T>(fn: () => T): T => {
    const had = process.env.FORMERCIAL_RENDER_SEGMENTS
    delete process.env.FORMERCIAL_RENDER_SEGMENTS
    try {
      return fn()
    } finally {
      if (had !== undefined) process.env.FORMERCIAL_RENDER_SEGMENTS = had
    }
  }

  test('a short render stays serial: the launches cost more than they return', () => {
    expect(noEnv(() => segmentCount(10, 10, 16))).toBe(1)
    expect(noEnv(() => segmentCount(39, 10, 16))).toBe(1)
  })

  test('a long one is split, but never past the cap or the cores', () => {
    expect(noEnv(() => segmentCount(1800, 30, 16))).toBe(4)
    expect(noEnv(() => segmentCount(1800, 30, 8))).toBe(2)
    // A machine with few cores keeps its browser to itself.
    expect(noEnv(() => segmentCount(1800, 30, 2))).toBe(1)
  })

  test('asked for outright, it is honoured', () => {
    process.env.FORMERCIAL_RENDER_SEGMENTS = '2'
    try {
      // Even on a short render, where the automatic answer would be 1.
      expect(segmentCount(10, 10, 16)).toBe(2)
      expect(segmentCount(1, 10, 16)).toBe(1)
    } finally {
      delete process.env.FORMERCIAL_RENDER_SEGMENTS
    }
  })
})
