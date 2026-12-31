import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import type { Timeline } from '@/core/project/timeline'
import { hasCommand } from './media'
import { audioGraph, placed, duckRatio } from './audio'

const timeline = (...scenes: { start: number; length: number; clip?: string }[]): Timeline => ({
  scenes: scenes.map((s, i) => ({
    id: String.fromCharCode(97 + i),
    start: s.start,
    length: s.length,
    ...(s.clip ? { clip: { path: s.clip, seconds: s.length } } : {}),
  })),
  total: scenes.reduce((t, s) => t + s.length, 0),
})

const VOICED = timeline({ start: 0, length: 1, clip: 'voice/a.mp3' }, { start: 1, length: 2 })

describe('audioGraph', () => {
  test('a silent timeline still carries room tone, not an exactly silent track', () => {
    // This is the worst case the tone exists for: nothing spoken and no bed used
    // to mean a track of mathematically exact zero for the whole video.
    const { filter, inputs } = audioGraph(timeline({ start: 0, length: 2 }))
    expect(inputs).toEqual([])
    expect(filter).toContain('anoisesrc=color=pink:amplitude=0.007:seed=1:duration=2')
    expect(filter).toMatch(/alimiter=limit=0\.95:level=disabled\[aout\]$/)
    // No normaliser on this path: loudnorm would take the tone for the programme
    // and lift it to -14 LUFS.
    expect(filter).not.toContain('loudnorm')
  })

  test('the room tone is seeded, so the same project gives the same file', () => {
    // anoisesrc with the default seed of -1 gives different samples every run,
    // measured. That would break the contract that a render is reproducible.
    for (const filter of [
      audioGraph(timeline({ start: 0, length: 2 })).filter,
      audioGraph(VOICED).filter,
      audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 }).filter,
    ]) {
      expect(filter).toContain('seed=1')
    }
  })

  test('every soundtrack has the tone laid under it, unfaded, below the ceiling', () => {
    for (const filter of [
      audioGraph(VOICED).filter,
      audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 }).filter,
      audioGraph(timeline({ start: 0, length: 3 }), { input: 1, volume: 0.3, duck: 0.35 }).filter,
    ]) {
      expect(filter).toContain('[mixed][tone]amix=inputs=2:normalize=0:duration=longest,alimiter=')
      // The tone is mixed in after the fade, so the held silence at each end
      // keeps its floor instead of returning to exact zero.
      const tone = filter.indexOf('[tone]')
      expect(filter.lastIndexOf('afade')).toBeLessThan(tone === -1 ? Infinity : tone)
    }
  })

  test('every clip is resampled and laid out in stereo before it is mixed', () => {
    // amix negotiates one format across its inputs: a 24 kHz mono clip left
    // alone takes the whole soundtrack down with it.
    const { filter } = audioGraph(VOICED)
    expect(filter).toContain('[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo')
    expect(filter.indexOf('aresample')).toBeLessThan(filter.indexOf('amix'))
  })

  test('the music bed is brought to the same format', () => {
    const { filter } = audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 })
    expect(filter).toContain('[2:a]volume=0.3,aresample=48000,aformat=')
  })

  test('voice alone is padded, so the picture never outlasts the sound', () => {
    expect(audioGraph(VOICED).filter).toContain('amix=inputs=1:normalize=0,apad,')
  })

  test('the sidechain key is padded, so the bed survives the last spoken word', () => {
    const { filter } = audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 })
    expect(filter).toContain('[vkey]apad,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[vkeyed]')
    expect(filter).toContain('[bed][vkeyed]sidechaincompress=')
  })

  test('every soundtrack is normalised and ends under the ceiling', () => {
    // Platforms only turn a video down, so an unnormalised render stays quiet.
    const ends = [
      audioGraph(VOICED).filter,
      audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 }).filter,
      audioGraph(timeline({ start: 0, length: 2 }), { input: 1, volume: 0.3, duck: 0.35 }).filter,
    ]
    for (const filter of ends) {
      // loudnorm emits 192 kHz whatever goes in.
      expect(filter).toContain('loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000')
      expect(filter).toMatch(/alimiter=limit=0\.95:level=disabled\[aout\]$/)
    }
  })

  test('the bed fades in and out instead of starting and stopping dead', () => {
    // The bed is looped past the end of the picture and cut by `-t`, so without
    // a fade it begins abruptly and is chopped off mid-note.
    for (const filter of [
      audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 }).filter,
      audioGraph(timeline({ start: 0, length: 3 }), { input: 1, volume: 0.3, duck: 0.35 }).filter,
    ]) {
      // A 3 s render is held to a sixth each: 0.5 s in, 0.5 s out from 2.5 s.
      expect(filter).toContain('afade=t=in:st=0:d=0.500')
      expect(filter).toContain('afade=t=out:st=2.500:d=0.500')
      // After the normaliser, which would otherwise lift the fade back out.
      expect(filter.indexOf('loudnorm')).toBeLessThan(filter.indexOf('afade'))
      expect(filter.indexOf('afade')).toBeLessThan(filter.indexOf('alimiter'))
    }
  })

  test('a render too short for a full fade gets a shorter one, not an overlapping pair', () => {
    const { filter } = audioGraph(timeline({ start: 0, length: 1.2 }), {
      input: 1,
      volume: 0.3,
      duck: 0.35,
    })
    // A sixth each, so the two never cross.
    expect(filter).toContain('afade=t=in:st=0:d=0.200')
    expect(filter).toContain('afade=t=out:st=1.000:d=0.200')
  })

  test('the looped bed is bounded inside the graph, not just by the output -t', () => {
    expect(audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 }).filter).toContain('atrim=0:3')
    expect(
      audioGraph(timeline({ start: 0, length: 3 }), { input: 1, volume: 0.3, duck: 0.35 }).filter,
    ).toContain('atrim=0:3')
  })

  test('a bed too short for the picture is repeated as crossfaded copies', () => {
    const { filter } = audioGraph(timeline({ start: 0, length: 9 }), {
      input: 1,
      volume: 0.3,
      duck: 0.35,
      copies: 3,
      overlap: 2,
    })
    // One input per copy, each brought to the same format before it is faded.
    expect(filter).toContain(
      '[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[c0]',
    )
    expect(filter).toContain(
      '[3:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[c2]',
    )
    // Chained, the last one landing on the label the bed is built from.
    expect(filter).toContain('[c0][c1]acrossfade=d=2.000:c1=tri:c2=tri[x1]')
    expect(filter).toContain('[x1][c2]acrossfade=d=2.000:c1=tri:c2=tri[bedsrc]')
    expect(filter).toContain('[bedsrc]aresample=48000')

    // With voice the bed is built straight off that label instead.
    const voiced = audioGraph(VOICED, {
      input: 2,
      volume: 0.3,
      duck: 0.35,
      copies: 2,
      overlap: 2,
    }).filter
    expect(voiced).toContain('[c0][c1]acrossfade=d=2.000:c1=tri:c2=tri[bedsrc]')
    expect(voiced).toContain('[bedsrc]volume=0.3,')
  })

  test('a bed that outlasts the picture is left as one input', () => {
    const { filter } = audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35, copies: 1 })
    expect(filter).not.toContain('acrossfade')
    expect(filter).toContain('[2:a]volume=0.3,')
  })

  test('duck is an amount of ducking, turned into a ratio', () => {
    // 0.35 means the bed drops to about a third: -20*log10(0.35) = 9.1 dB.
    expect(duckRatio(1)).toBe('1.00')
    expect(duckRatio(0.5)).toBe('1.56')
    expect(duckRatio(0.35)).toBe('2.19')
    // Past the headroom a normalised key gives, the ratio is held at the most
    // the filter usefully takes.
    expect(duckRatio(0.1)).toBe('20.00')
    expect(duckRatio(0)).toBe('20.00')
  })

  test('the key is normalised before it drives the ducker', () => {
    // Un-normalised, the reduction follows the clip's own level instead of duck.
    const { filter } = audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 })
    expect(filter).toContain('[vkey]apad,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[vkeyed]')
    expect(filter).toContain('ratio=2.19')
    // 300 ms is shorter than the pauses inside real speech.
    expect(filter).toContain('attack=20:release=800')
  })

  test('a voice-only soundtrack is not faded: it has no bed to shape', () => {
    expect(audioGraph(VOICED).filter).not.toContain('afade')
  })

  test('a music-only render keeps the level the author asked for', () => {
    // With no voice to balance against, volume is the programme level itself.
    // Under the normaliser it would simply be undone: 0.05 and 1 both land on
    // -14 LUFS, which is how this regressed in the first place.
    const { filter } = audioGraph(timeline({ start: 0, length: 2 }), {
      input: 1,
      volume: 0.25,
      duck: 0.35,
    })
    expect(filter).toMatch(/loudnorm=[^;]*,volume=0\.25,afade[^;]*\[mixed\]/)
  })

  test('with voice, the bed volume stays a balance and goes in before the mix', () => {
    const { filter } = audioGraph(VOICED, { input: 2, volume: 0.3, duck: 0.35 })
    expect(filter).toContain('[2:a]volume=0.3,aresample=48000,aformat=')
    expect(filter.indexOf('volume=0.3')).toBeLessThan(filter.indexOf('amix=inputs=2'))
  })

  test('clips are delayed to their scene start, and listed in order', () => {
    const { filter, inputs } = audioGraph(
      timeline(
        { start: 0, length: 1, clip: 'voice/a.mp3' },
        { start: 1, length: 1, clip: 'voice/b.mp3' },
      ),
    )
    expect(inputs).toEqual(['voice/a.mp3', 'voice/b.mp3'])
    expect(filter).toContain('adelay=0:all=1[v0]')
    expect(filter).toContain('adelay=1000:all=1[v1]')
  })

  test("a recording's dead air is cut from the clip, not left for the delay to carry", () => {
    const { filter } = audioGraph({
      scenes: [
        {
          id: 'a',
          start: 2,
          length: 1,
          clip: { path: 'voice/a.mp3', seconds: 1, trim: { start: 1.42, end: 2.42 } },
        },
      ],
      total: 3,
    })
    // Trimmed first, then the timestamps restart: without asetpts, adelay would
    // measure from where the trim began and put the clip back where it was.
    expect(filter).toContain('atrim=start=1.420:end=2.420,asetpts=N/SR/TB,')
    expect(filter.indexOf('atrim')).toBeLessThan(filter.indexOf('adelay'))
    expect(filter).toContain('adelay=2000:all=1[v0]')
  })

  test('a clip with nothing to cut is passed through untouched', () => {
    expect(audioGraph(VOICED).filter).not.toContain('atrim')
  })

  test('a clip is brought to level before the mix, not after it', () => {
    const { filter } = audioGraph({
      scenes: [
        { id: 'a', start: 0, length: 1, clip: { path: 'voice/a.mp3', seconds: 1, gain: 4.2 } },
      ],
      total: 1,
    })
    expect(filter).toContain('volume=4.2dB')
    // Before amix: two clips levelled after it would still be mixed at the
    // levels they came in at, and the duck would be read off that.
    expect(filter.indexOf('volume=4.2dB')).toBeLessThan(filter.indexOf('amix'))
  })

  test('a clip already at the level gets no volume filter', () => {
    expect(audioGraph(VOICED).filter).not.toContain('volume=')
  })

  test('duck reaches the filter as the ratio its amount needs, clamped', () => {
    const ratio = (duck: number) =>
      /ratio=([\d.]+)/.exec(audioGraph(VOICED, { input: 2, volume: 1, duck })!.filter)![1]
    // Was 1/duck, which is a ratio and not an amount: 0.5 gave '2.00' and with it
    // whatever reduction the clip's own level happened to produce.
    expect(ratio(0.5)).toBe('1.56')
    expect(ratio(0.01)).toBe('20.00')
    expect(ratio(2)).toBe('1.00')
  })
})

// The defects these guard against were both invisible in the filter string on
// their own: the only way to see them is to run the graph and probe the result.
describe('audioGraph, run through ffmpeg', () => {
  let ready = false
  beforeAll(async () => {
    ready = await hasCommand('ffmpeg').catch(() => false)
  })

  /** Build the soundtrack the driver would build, and report what came out. */
  function soundtrack(music: boolean) {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    const out = join(dir, 'out.mp4')
    const clip = join(dir, 'a.mp3')
    const bed = join(dir, 'bed.mp3')
    // What edge-tts actually produces: 24 kHz, mono, one second of it.
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:d=1',
      '-ar',
      '24000',
      '-ac',
      '1',
      clip,
    ])
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=f=200:d=2',
      '-ar',
      '44100',
      '-ac',
      '2',
      bed,
    ])

    const total = 3
    const graph = audioGraph(VOICED, music ? { input: 2, volume: 0.3, duck: 0.35 } : undefined)
    const args = [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=black:s=64x64:d=${total}`,
      '-i',
      clip,
      ...(music ? ['-stream_loop', '-1', '-i', bed] : []),
      '-filter_complex',
      graph.filter,
      '-map',
      '0:v',
      '-map',
      '[aout]',
      // Deliberately no -ar/-ac here: those would force the container's format
      // and hide a graph that mixed everything down to 24 kHz mono first.
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      String(total),
      out,
    ]
    execFileSync('ffmpeg', args)

    const probe = (entries: string, stream: string) =>
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-select_streams',
        stream,
        '-show_entries',
        entries,
        '-of',
        'csv=p=0',
        out,
      ])
        .toString()
        .trim()
    // What a platform would measure on the delivered file. loudnorm prints its
    // summary to stderr, so this reads stderr rather than stdout.
    const measured = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-nostats',
        '-i',
        out,
        '-af',
        'loudnorm=print_format=summary',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8' },
    ).stderr
    const reading = (label: string) =>
      Number(new RegExp(`Input ${label}:\\s*(-?[\\d.]+)`).exec(measured)?.[1])
    return {
      rate: Number(probe('stream=sample_rate', 'a:0')),
      channels: Number(probe('stream=channels', 'a:0')),
      seconds: Number(probe('stream=duration', 'a:0')),
      lufs: reading('Integrated'),
      peak: reading('True Peak'),
      total,
    }
  }

  test('a voiced render is 48 kHz stereo, not the voice clip’s 24 kHz mono', (ctx) => {
    if (!ready) return ctx.skip()
    const { rate, channels } = soundtrack(true)
    expect(rate).toBe(48_000)
    expect(channels).toBe(2)
  }, 60_000)

  test('the soundtrack runs the full length of the picture, with music', (ctx) => {
    if (!ready) return ctx.skip()
    const { seconds, total } = soundtrack(true)
    expect(Math.abs(seconds - total)).toBeLessThan(0.2)
  }, 60_000)

  test('the delivered file lands near -14 LUFS, under the peak ceiling', (ctx) => {
    if (!ready) return ctx.skip()
    const { lufs, peak } = soundtrack(true)
    // Single-pass loudnorm, so about a LU of slack; the quiet source it starts
    // from measures near -21.
    expect(Math.abs(lufs - -14)).toBeLessThan(1.5)
    expect(peak).toBeLessThan(-1)
  }, 60_000)

  test('a quiet music-only render really is quieter', (ctx) => {
    if (!ready) return ctx.skip()
    const loudness = (volume: number) => {
      const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
      const bed = join(dir, 'bed.wav')
      const out = join(dir, 'out.wav')
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'anoisesrc=d=12:c=pink:r=48000',
        '-ac',
        '2',
        bed,
      ])
      const { filter } = audioGraph(timeline({ start: 0, length: 12 }), {
        input: 1,
        volume,
        duck: 0.35,
      })
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=black:s=64x64:d=12',
        '-i',
        bed,
        '-filter_complex',
        filter,
        '-map',
        '[aout]',
        '-t',
        '12',
        out,
      ])
      const summary = spawnSync(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i',
          out,
          '-af',
          'loudnorm=print_format=summary',
          '-f',
          'null',
          '-',
        ],
        { encoding: 'utf8' },
      ).stderr
      return Number(/Input Integrated:\s*(-?[\d.]+)/.exec(summary)?.[1])
    }
    const [full, quarter] = [loudness(1), loudness(0.25)]
    expect(Math.abs(full - -14)).toBeLessThan(1.5)
    // 0.25 is about 12 dB down; the normaliser must not have eaten it.
    expect(full - quarter).toBeGreaterThan(8)
  }, 120_000)

  test('the fade is real: the bed starts and ends quieter than its middle', (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    const bed = join(dir, 'bed.wav')
    const out = join(dir, 'out.wav')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=12:sample_rate=48000',
      '-ac',
      '2',
      bed,
    ])
    const { filter } = audioGraph(timeline({ start: 0, length: 12 }), {
      input: 1,
      volume: 1,
      duck: 0.35,
    })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=64x64:d=12',
      '-i',
      bed,
      '-filter_complex',
      filter,
      '-map',
      '[aout]',
      '-t',
      '12',
      out,
    ])

    // Peak level over a window, in dBFS, through astats.
    const peak = (start: number, length: number) => {
      const summary = spawnSync(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i',
          out,
          '-af',
          `atrim=${start}:${start + length},astats=measure_overall=Peak_level:measure_perchannel=none`,
          '-f',
          'null',
          '-',
        ],
        { encoding: 'utf8' },
      ).stderr
      return Number(/Peak level dB:\s*(-?[\d.]+|-?inf)/.exec(summary)?.[1])
    }
    const [head, middle, tail] = [peak(0, 0.25), peak(5, 1), peak(11.75, 0.25)]
    expect(middle - head).toBeGreaterThan(10)
    expect(middle - tail).toBeGreaterThan(10)
  }, 120_000)

  test('a crossfaded loop covers the picture without a step at the seam', (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    // 333.7 Hz over 4 s is 1334.8 cycles, so the track ends mid-cycle and plain
    // concatenation steps. A whole number of cycles would not, and would make
    // this test pass against anything: 333 Hz measures 0.004, 333.7 measures 0.085.
    const bed = join(dir, 'bed.wav')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=333.7:duration=4:sample_rate=48000',
      '-ac',
      '2',
      bed,
    ])

    /** The largest jump between neighbouring samples, as a fraction of full scale. */
    const biggestStep = (pcm: Int16Array) => {
      let worst = 0
      for (let i = 1; i < pcm.length; i++) worst = Math.max(worst, Math.abs(pcm[i] - pcm[i - 1]))
      return worst / 32768
    }
    const pcmOf = (args: string[]) => {
      const raw = execFileSync(
        'ffmpeg',
        [...args, '-f', 's16le', '-ac', '1', '-ar', '48000', '-'],
        { maxBuffer: 1 << 28 },
      )
      return new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength >> 1)
    }

    // 4 copies of a 4 s track overlapping 2 s is 4*4 - 3*2 = 10 s, which is what
    // bedPlan computes here; 3 would be 8 and fall short of the picture.
    const copies = 4
    const { filter } = audioGraph(timeline({ start: 0, length: 10 }), {
      input: 1,
      volume: 1,
      duck: 0.35,
      copies,
      overlap: 2,
    })
    const mix = pcmOf([
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=64x64:d=10',
      ...Array.from({ length: copies }, () => ['-i', bed]).flat(),
      '-filter_complex',
      filter,
      '-map',
      '[aout]',
      '-t',
      '10',
    ])

    // Without this the test is vacuous: with one copy the 4 s bed simply stops
    // at 4 s, and a soundtrack with no loop in it trivially has no seam.
    expect(mix.length / 48000).toBeGreaterThan(9.5)

    // The seam is what this is for: concatenation steps, the crossfade does not.
    const looped = biggestStep(pcmOf(['-v', 'error', '-stream_loop', '-1', '-i', bed, '-t', '10']))
    expect(looped).toBeGreaterThan(0.05)
    expect(biggestStep(mix)).toBeLessThan(looped / 4)
  }, 120_000)

  test('a project with nothing spoken still delivers a floor, not exact zero', (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    const out = join(dir, 'out.wav')
    // No audio input at all: the graph is a source filter on its own, which has
    // to work beside the picture input.
    const { filter, inputs } = audioGraph(timeline({ start: 0, length: 3 }))
    expect(inputs).toEqual([])
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=64x64:d=3',
      '-filter_complex',
      filter,
      '-map',
      '[aout]',
      '-t',
      '3',
      out,
    ])

    const stats = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-nostats',
        '-i',
        out,
        '-af',
        'astats=measure_perchannel=none',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8' },
    ).stderr
    const rms = Number(/RMS level dB:\s*(-?[\d.]+|-inf)/.exec(stats)?.[1])
    // Was -inf: a track of mathematically exact zero.
    expect(Number.isFinite(rms)).toBe(true)
    expect(rms).toBeGreaterThan(-75)
    expect(rms).toBeLessThan(-45)
  }, 120_000)

  test('the gap after the voice has a floor under it', (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    const clip = join(dir, 'a.mp3')
    const out = join(dir, 'out.wav')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=220:duration=1:sample_rate=24000',
      '-ac',
      '1',
      clip,
    ])
    const { filter } = audioGraph(
      timeline({ start: 0, length: 1, clip: 'a.mp3' }, { start: 1, length: 3 }),
    )
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=64x64:d=4',
      '-i',
      clip,
      '-filter_complex',
      filter,
      '-map',
      '[aout]',
      '-t',
      '4',
      out,
    ])

    // A window well inside the held silence after the last word.
    const stats = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-nostats',
        '-i',
        out,
        '-af',
        'atrim=2:3.5,astats=measure_perchannel=none',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8' },
    ).stderr
    const rms = Number(/RMS level dB:\s*(-?[\d.]+|-inf)/.exec(stats)?.[1])
    expect(Number.isFinite(rms)).toBe(true)
    expect(rms).toBeGreaterThan(-75)
  }, 120_000)

  test('the same project gives the same bytes twice', (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    const { filter } = audioGraph(timeline({ start: 0, length: 3 }))
    const render = (name: string) => {
      const out = join(dir, name)
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=black:s=64x64:d=3',
        '-filter_complex',
        filter,
        '-map',
        '[aout]',
        '-t',
        '3',
        out,
      ])
      return readFileSync(out)
    }
    // anoisesrc without a seed differs run to run, which would make a re-render
    // of an unchanged project a different file.
    expect(render('one.wav').equals(render('two.wav'))).toBe(true)
  }, 120_000)

  test('a very quiet clip still ducks the bed by the amount asked for', (ctx) => {
    if (!ready) return ctx.skip()
    // The old failure mode exactly: with an un-normalised key, a clip this quiet
    // sat below the threshold and ducked the bed by about half a dB. duck 0.35
    // asks for 9.1 dB.
    //
    // The clip is deliberately far quieter than the bed, because [aout] carries
    // the voice too — at a normal level the voice dominates the speech window and
    // the bed cannot be measured through the delivered mix at all.
    const dir = mkdtempSync(join(tmpdir(), 'formercial-audio-'))
    const clip = join(dir, 'k.wav')
    const bed = join(dir, 'bed.wav')
    const out = join(dir, 'out.wav')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=300:duration=6:sample_rate=48000',
      '-af',
      "volume=0.02,volume='if(lt(mod(t,2),1),1,0)':eval=frame",
      '-ac',
      '2',
      clip,
    ])
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anoisesrc=color=pink:amplitude=0.3:seed=2:duration=6:sample_rate=48000',
      '-ac',
      '2',
      bed,
    ])

    const { filter } = audioGraph(timeline({ start: 0, length: 6, clip: 'k.wav' }), {
      input: 2,
      volume: 1,
      duck: 0.35,
    })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=64x64:d=6',
      '-i',
      clip,
      '-i',
      bed,
      '-filter_complex',
      filter,
      '-map',
      '[aout]',
      '-t',
      '6',
      out,
    ])

    const rms = (from: number, to: number) => {
      const stats = spawnSync(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i',
          out,
          '-af',
          `atrim=${from}:${to},astats=measure_perchannel=none`,
          '-f',
          'null',
          '-',
        ],
        { encoding: 'utf8' },
      ).stderr
      return Number(/RMS level dB:\s*(-?[\d.]+)/.exec(stats)?.[1])
    }
    // Key on over 2-3, off over 3-4; the gap window avoids the 800 ms recovery.
    const reduction = rms(3.75, 3.95) - rms(2.4, 2.9)
    expect(reduction).toBeGreaterThan(5)
  }, 180_000)

  test('the soundtrack runs the full length of the picture, without music', (ctx) => {
    if (!ready) return ctx.skip()
    const { seconds, total, rate, channels } = soundtrack(false)
    expect(Math.abs(seconds - total)).toBeLessThan(0.2)
    expect([rate, channels]).toEqual([48_000, 2])
  }, 60_000)
})

describe('sounds laid over the scenes', () => {
  const withSounds = (...scenes: { start: number; length: number; sounds?: unknown[] }[]) => ({
    scenes: scenes.map((s, i) => ({
      id: String.fromCharCode(97 + i),
      start: s.start,
      length: s.length,
      ...(s.sounds ? { sounds: s.sounds } : {}),
    })),
    total: scenes.reduce((t, s) => t + s.length, 0),
  })

  test("a sound's time is measured from its own scene, not from the video", () => {
    const { filter, inputs } = audioGraph(
      withSounds(
        { start: 0, length: 2 },
        { start: 2, length: 2, sounds: [{ file: 'media/hit.mp3', at: 0.5, volume: 1, pan: 0 }] },
      ) as never,
    )
    expect(inputs).toEqual(['media/hit.mp3'])
    // 2 s into the video, 0.5 s into the scene. Re-timing the scene moves it.
    expect(filter).toContain('adelay=2500:all=1')
  })

  test('one file used several times is read once', () => {
    const hit = (at: number) => ({ file: 'media/hit.mp3', at, volume: 1, pan: 0 })
    const { filter, inputs } = audioGraph(
      withSounds({ start: 0, length: 4, sounds: [hit(0), hit(1), hit(2)] }) as never,
    )
    // One input, not three, and asplit hands out the decoded copies.
    expect(inputs).toEqual(['media/hit.mp3'])
    expect(filter).toContain('asplit=3')
    expect(filter).toContain('adelay=0:all=1')
    expect(filter).toContain('adelay=1000:all=1')
    expect(filter).toContain('adelay=2000:all=1')
  })

  test('a single use needs no split', () => {
    const { filter } = audioGraph(
      withSounds({
        start: 0,
        length: 2,
        sounds: [{ file: 'media/hit.mp3', at: 0, volume: 1, pan: 0 }],
      }) as never,
    )
    expect(filter).not.toContain('asplit=1')
  })

  test('the files come after the clips, so the music still lands on its own input', () => {
    const t = {
      scenes: [
        {
          id: 'a',
          start: 0,
          length: 2,
          clip: { path: 'voice/a.mp3', seconds: 2 },
          sounds: [{ file: 'media/hit.mp3', at: 0, volume: 1, pan: 0 }],
        },
      ],
      total: 2,
    }
    const { inputs } = audioGraph(t as never)
    expect(inputs).toEqual(['voice/a.mp3', 'media/hit.mp3'])
    // The caller numbers the music from inputs.length, so a sound taking an
    // input of its own has to be counted there or the bed reads the wrong file.
    const { filter } = audioGraph(t as never, { input: inputs.length + 1, volume: 0.3, duck: 0.35 })
    expect(filter).toContain('[3:a]')
    expect(filter).toContain('[2:a]')
  })

  test('the ceiling still closes the graph, with the effects inside it', () => {
    const { filter } = audioGraph(
      withSounds({
        start: 0,
        length: 2,
        sounds: [{ file: 'media/hit.mp3', at: 0, volume: 1, pan: 0 }],
      }) as never,
    )
    // Nothing promises effects do not overlap each other or the voice, so the
    // limiter is the only thing standing between a stack of hits and a clipped
    // mix: it has to come after them, not before.
    expect(filter.indexOf('[e0]')).toBeLessThan(filter.indexOf('alimiter'))
    expect(filter.trimEnd().endsWith('[aout]')).toBe(true)
  })

  test('volume is left out when the file is to play as it is', () => {
    const { filter } = audioGraph(
      withSounds({
        start: 0,
        length: 2,
        sounds: [{ file: 'media/hit.mp3', at: 0, volume: 1, pan: 0 }],
      }) as never,
    )
    expect(filter).not.toContain('volume=1.00')
    const quieter = audioGraph(
      withSounds({
        start: 0,
        length: 2,
        sounds: [{ file: 'media/hit.mp3', at: 0, volume: 0.4, pan: 0 }],
      }) as never,
    ).filter
    expect(quieter).toContain('volume=0.40')
  })
})

describe('where a sound sits across the frame', () => {
  test('a centred sound needs no filter at all', () => {
    expect(placed(0)).toBe('')
  })

  test('it keeps its power across the picture, so nothing dips in the middle', () => {
    for (const pan of [-1, -0.5, -0.2, 0.2, 0.5, 1]) {
      const [, l, r] = /c0=([\d.]+)\*c0\|c1=([\d.]+)\*c1/.exec(placed(pan))!
      // A linear pan dips about 3 dB halfway; squares summing to the same thing
      // everywhere is what keeps a sound crossing the frame at one loudness. Two,
      // not one: the centre is the no-filter case, which is 1 in each channel.
      expect(Number(l) ** 2 + Number(r) ** 2, `pan ${pan}`).toBeCloseTo(2, 2)
    }
  })

  test('the centre is that same power, so a hair off centre is not a 3 dB drop', () => {
    // The gap this closes: plain cos/sin gives 0.707 either side at pan 0.001,
    // half the power of the unpanned sound it is meant to be indistinguishable
    // from, so the quietest hit in a mix was the one nobody meant to move.
    const [, l, r] = /c0=([\d.]+)\*c0\|c1=([\d.]+)\*c1/.exec(placed(0.001))!
    expect(Number(l) ** 2 + Number(r) ** 2).toBeCloseTo(2, 2)
    expect(Number(l)).toBeCloseTo(1, 2)
    expect(Number(r)).toBeCloseTo(1, 2)
  })

  test('left is left and right is right, and hard means hard', () => {
    const hardLeft = /c0=([\d.]+)\*c0\|c1=([\d.]+)\*c1/.exec(placed(-1))!
    expect(Number(hardLeft[1])).toBeCloseTo(Math.SQRT2, 2)
    expect(Number(hardLeft[2])).toBeCloseTo(0, 2)
    const right = /c0=([\d.]+)\*c0\|c1=([\d.]+)\*c1/.exec(placed(0.5))!
    expect(Number(right[2])).toBeGreaterThan(Number(right[1]))
  })

  test('each channel keeps its own content, so a stereo file is not folded to mono', () => {
    // c0 from c0 and c1 from c1: a pan that mixed them would make a stereo
    // whoosh mono on its way past the middle.
    expect(placed(0.4)).toMatch(/c0=[\d.]+\*c0\|c1=[\d.]+\*c1/)
  })

  test('it reaches the graph on the sound that asked for it', () => {
    const { filter } = audioGraph({
      scenes: [
        {
          id: 'a',
          start: 0,
          length: 2,
          sounds: [{ file: 'media/hit.mp3', at: 0, volume: 1, pan: 1 }],
        },
      ],
      total: 2,
    } as never)
    expect(filter).toContain('pan=stereo|')
    // Placed before the delay, which only moves it in time.
    expect(filter.indexOf('pan=stereo')).toBeLessThan(filter.indexOf('adelay'))
  })
})

describe('a sound in a real render', () => {
  test('the hit lands in the second the scene asked for, and nowhere else', () => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-sfx-'))
    const hit = join(dir, 'hit.wav')
    const out = join(dir, 'out.mp4')
    // Half a second of tone, to be dropped two seconds in.
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=f=880:r=48000:d=0.5',
      hit,
    ])

    const total = 4
    // No voice and no music, so anything above the room tone is the hit.
    const graph = audioGraph({
      scenes: [
        { id: 'a', start: 0, length: 2 },
        { id: 'b', start: 2, length: 2, sounds: [{ file: hit, at: 0, volume: 1, pan: 0 }] },
      ],
      total,
    } as never)
    expect(graph.inputs).toEqual([hit])

    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=black:s=64x64:d=${total}`,
      ...graph.inputs.flatMap((f) => ['-i', f]),
      '-filter_complex',
      graph.filter,
      '-map',
      '0:v',
      '-map',
      '[aout]',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      String(total),
      out,
    ])

    // The room tone sits around -55 dB and the hit far above it, so where the
    // file is not silent at -40 dB is where the hit is.
    const log = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-nostats',
        '-i',
        out,
        '-af',
        'silencedetect=noise=-40dB:d=0.1',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8' },
    ).stderr
    const ends = [...log.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => Number(m[1]))
    const starts = [...log.matchAll(/silence_start:\s*([\d.]+)/g)].map((m) => Number(m[1]))

    // Quiet from the top, loud from 2 s — where the scene starts — and quiet
    // again half a second later, which is the length of the sound. (The encoder
    // reports one more boundary at the end of the file; only the first pair is
    // the sound.)
    expect(ends[0]!, `hit starts at ${ends[0]} (ends ${ends.join(', ')})`).toBeGreaterThan(1.9)
    expect(ends[0]!).toBeLessThan(2.15)
    const stops = starts.find((x) => x > ends[0]!)
    expect(stops, `hit ends at ${stops} (starts ${starts.join(', ')})`).toBeGreaterThan(2.4)
    expect(stops!).toBeLessThan(2.7)
  }, 60_000)
})
