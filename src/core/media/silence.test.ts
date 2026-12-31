// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { CLIP_LUFS, measureGain, measureTrim, readLoudness, readSilence } from './silence'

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

describe('reading what ffmpeg says about level', () => {
  test('it reads the integrated loudness out of the summary', () => {
    const log = `
[Parsed_ebur128_0 @ 0x1] Summary:

  Integrated loudness:
    I:         -31.8 LUFS
    Threshold: -41.8 LUFS
`
    expect(readLoudness(log)).toBe(-31.8)
  })

  test('silence has no level to correct', () => {
    expect(readLoudness('    I:         -inf LUFS\n')).toBeUndefined()
    expect(readLoudness('')).toBeUndefined()
  })
})

describe('measuring how loud a recording is', () => {
  const tone = (db: number) => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-gain-'))
    const file = join(dir, 'take.wav')
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=48000:d=4',
      '-af',
      `volume=${db}dB`,
      file,
    ])
    return file
  }

  // lavfi's sine at full scale measures -21.8 LUFS, a dB under where clips are
  // levelled to, so these numbers are the real ones and not a derivation.
  test('a quieter take asks for more gain, dB for dB', async () => {
    const full = await measureGain(tone(0), 4)
    const down = await measureGain(tone(-6), 4)
    expect(full, 'full scale').toBeCloseTo(1, 1)
    expect(down, '6 dB down').toBeCloseTo(7, 1)
    expect(down! - full!).toBeCloseTo(6, 1)
  }, 60_000)

  test('nothing is moved more than 12 dB, however far off it is', async () => {
    // 21 dB down asks for 21. A take this far off is a microphone problem, and
    // lifting it that far lifts the room with it: past the cap the honest
    // answer is to record it again, so it is left sounding wrong on purpose.
    expect(await measureGain(tone(-20), 4)).toBe(12)
  }, 60_000)

  test('a take already at the level is left alone', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-gain-'))
    const file = join(dir, 'level.wav')
    // A dB above full scale measures exactly CLIP_LUFS; float samples so the
    // lift does not clip and change the level it is being measured for.
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=48000:d=4',
      '-af',
      'volume=1dB',
      '-c:a',
      'pcm_f32le',
      file,
    ])
    // Nothing to do, so no filter is added at all.
    expect(await measureGain(file, 4)).toBeUndefined()
    expect(CLIP_LUFS).toBe(-20.8)
  }, 60_000)

  test('a silent take has no level to correct', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-gain-'))
    const file = join(dir, 'quiet.wav')
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=mono:d=4',
      file,
    ])
    expect(await measureGain(file, 4)).toBeUndefined()
  }, 60_000)

  test('a take longer than half an hour is not decoded at all', async () => {
    // Both measurements decode a file that arrived over the network, on a
    // request anyone with the project open can make. The file here does not
    // exist, so anything reaching ffmpeg would fail: what is asserted is that
    // the length is checked before ffmpeg is reached.
    expect(await measureGain('/nonexistent/take.wav', 2 * 3600)).toBeUndefined()
    expect(await measureTrim('/nonexistent/take.wav', 2 * 3600)).toEqual({ start: 0, end: 7200 })
  })
})
