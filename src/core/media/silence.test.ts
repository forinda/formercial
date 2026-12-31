// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { measureTrim, readSilence } from './silence'

describe('reading what ffmpeg says about silence', () => {
  test('a take that opens with dead air starts where the speech does', () => {
    const log = `
[silencedetect @ 0x1] silence_start: 0
[silencedetect @ 0x1] silence_end: 1.42 | silence_duration: 1.42
`
    expect(readSilence(log, 6)).toEqual({ start: 1.42, end: 6 })
  })

  test('a trailing silence counts whether or not ffmpeg closes it', () => {
    // It reports an end at EOF as readily as it leaves one open. Reading only
    // the open case left every trailing silence in the clip.
    const closed = `
[silencedetect @ 0x1] silence_start: 0
[silencedetect @ 0x1] silence_end: 2.000042 | silence_duration: 2.000042
[silencedetect @ 0x1] silence_start: 3
[silencedetect @ 0x1] silence_end: 5 | silence_duration: 2
`
    expect(readSilence(closed, 5)).toEqual({ start: 2.000042, end: 3 })
  })

  test('a silence that never ends ran to the end of the file', () => {
    const log = `
[silencedetect @ 0x1] silence_start: 0
[silencedetect @ 0x1] silence_end: 0.8 | silence_duration: 0.8
[silencedetect @ 0x1] silence_start: 4.6
`
    expect(readSilence(log, 6)).toEqual({ start: 0.8, end: 4.6 })
  })

  test('a pause in the middle is how someone talks, and is left alone', () => {
    // It neither begins at the top of the file nor runs to its end.
    const log = `
[silencedetect @ 0x1] silence_start: 2.1
[silencedetect @ 0x1] silence_end: 2.9 | silence_duration: 0.8
`
    expect(readSilence(log, 6)).toEqual({ start: 0, end: 6 })
  })

  test('a take with nothing in it is left whole', () => {
    // Trimming to nothing would collapse its scene; better that someone hears it.
    const log = '[silencedetect @ 0x1] silence_start: 0\n'
    expect(readSilence(log, 6)).toEqual({ start: 0, end: 6 })
  })

  test('silence nobody reported means nothing to cut', () => {
    expect(readSilence('', 6)).toEqual({ start: 0, end: 6 })
  })
})

describe('measuring a real recording', () => {
  test('it finds the speech between two seconds of nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-silence-'))
    const file = join(dir, 'take.wav')
    // Two seconds of silence, one of tone, two more of silence: what pressing
    // record early and stopping late sounds like.
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=mono:d=2',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=48000:d=1',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=mono:d=2',
      '-filter_complex',
      '[0:a][1:a][2:a]concat=n=3:v=0:a=1',
      file,
    ])
    return measureTrim(file, 5).then((trim) => {
      expect(trim.start, `start ${trim.start}`).toBeGreaterThan(1.8)
      expect(trim.start).toBeLessThan(2.2)
      expect(trim.end, `end ${trim.end}`).toBeGreaterThan(2.8)
      expect(trim.end).toBeLessThan(3.3)
    })
  }, 60_000)
})
