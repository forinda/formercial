import { describe, expect, test } from 'vitest'
import type { Timeline, TimelineSound } from '@/core/project/timeline'
import { DEFAULT_CPS } from '@/player/blocks'
import { SFX_DIR } from './sfx'
import { TYPING_VOLUME, typingFilesFor, typingPath, typingWav, withTypingSfx } from './typing'

const SOURCE = 'const a = 1\nconst b = 2\nconsole.log(a + b)\n'

const project = (blocks: unknown[], sfx = true) =>
  ({ sfx, scenes: [{ id: 'one', kind: 'blocks', blocks }] }) as never

const editor = (over: Record<string, unknown> = {}) => ({
  type: 'editor',
  file: 'a.ts',
  lang: 'ts',
  source: SOURCE,
  ...over,
})

const timeline = (sounds: TimelineSound[] = []): Timeline =>
  ({ scenes: [{ id: 'one', start: 0, length: 8, sounds }], total: 8 }) as Timeline

/** Mono 16-bit PCM, so the samples start at byte 44. */
const samples = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out = new Int16Array((bytes.length - 44) / 2)
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(44 + i * 2, true)
  return out
}

const SR = 48000

describe('the track itself', () => {
  test('it is a WAV, long enough for the typing and not much longer', () => {
    const bytes = typingWav(SOURCE, 20)
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
    const seconds = samples(bytes).length / SR
    const typing = SOURCE.length / 20
    expect(seconds).toBeGreaterThan(typing)
    expect(seconds).toBeLessThan(typing + 0.5)
  })

  test('the same source and speed give the same bytes', () => {
    // A render is a pure function of the project, sound included: two renders
    // of one lesson must not differ.
    expect(typingWav(SOURCE, 20)).toEqual(typingWav(SOURCE, 20))
  })

  test('a different source or speed gives a different track', () => {
    expect(typingWav(SOURCE, 20)).not.toEqual(typingWav(SOURCE, 30))
    expect(typingWav(SOURCE, 20)).not.toEqual(typingWav(`${SOURCE}x`, 20))
  })

  test('the keys land where the characters appear', () => {
    // `editorView` shows floor(since * cps) characters — a count, not an
    // index — so the first is on screen at 1 / cps and character i at
    // (i + 1) / cps. The earlier version of this test asserted peaks at
    // i / cps and so agreed with a sound a whole interval early.
    const cps = 10
    const s = samples(typingWav('abcd', cps))
    const loud = (at: number) => {
      const from = Math.round(at * SR)
      let peak = 0
      for (let i = from; i < Math.min(s.length, from + Math.round(0.03 * SR)); i++)
        peak = Math.max(peak, Math.abs(s[i]))
      return peak
    }
    for (let i = 0; i < 4; i++) expect([i, loud((i + 1) / cps) > 2000]).toEqual([i, true])
    // Nothing before the first character is on screen, so an extra key at
    // zero cannot pass.
    expect(loud(0)).toBeLessThan(loud(1 / cps) / 8)
    // And a clear gap between two keys at ten a second.
    expect(loud(0.16)).toBeLessThan(loud(0.2) / 4)
  })

  test('no two keys are the same sample', () => {
    // An identical click at an even rate reads as a machine rather than a
    // person. Each key is seeded from its own position.
    const s = samples(typingWav('aaaa', 10))
    const key = (i: number) => [
      ...s.slice(Math.round((i / 10) * SR) + 40, Math.round((i / 10) * SR) + 200),
    ]
    expect(key(1)).not.toEqual(key(2))
  })

  test('an empty source still gives a readable file', () => {
    expect(typingWav('', 20).length).toBeGreaterThanOrEqual(44)
  })

  test('a source far longer than any scene does not run away', () => {
    // ponytail: the schema puts no length limit on `source`, so the track is
    // capped. Two minutes is far past anything that fits on a screen.
    const huge = 'x'.repeat(200_000)
    const seconds = samples(typingWav(huge, 20)).length / SR
    expect(seconds).toBeLessThan(121)
  })
})

describe('where the keys go', () => {
  test('an editor block gets its keys, at the block’s own start', () => {
    const p = project([editor({ at: 2 })])
    const out = withTypingSfx(p, timeline())
    expect(out.scenes[0].sounds).toEqual([
      { file: typingPath(SOURCE, DEFAULT_CPS), at: 2, volume: TYPING_VOLUME, pan: 0 },
    ])
  })

  test('the path follows the block’s own speed', () => {
    const p = project([editor({ cps: 12 })])
    const out = withTypingSfx(p, timeline())
    expect(out.scenes[0].sounds?.[0].file).toBe(typingPath(SOURCE, 12))
  })

  test('the scene’s own sounds keep their place', () => {
    const mine = { file: 'media/mine.wav', at: 1, volume: 1, pan: 0 }
    const out = withTypingSfx(project([editor()]), timeline([mine]))
    expect(out.scenes[0].sounds?.[0]).toEqual(mine)
    expect(out.scenes[0].sounds).toHaveLength(2)
  })

  test('sfx: false leaves the timeline alone', () => {
    const p = project([editor()], false)
    const t = timeline()
    expect(withTypingSfx(p, t)).toBe(t)
    expect(typingFilesFor(p)).toEqual([])
  })

  test('a block that is not an editor types nothing', () => {
    const p = project([{ type: 'headline', text: 'hello' }])
    const t = timeline()
    expect(withTypingSfx(p, t)).toBe(t)
  })

  test('an editor with an empty source is silent', () => {
    const p = project([editor({ source: '' })])
    const t = timeline()
    expect(withTypingSfx(p, t)).toBe(t)
  })
})

describe('what gets staged', () => {
  test('one file per block', () => {
    const files = typingFilesFor(project([editor()]))
    expect(files).toHaveLength(1)
    expect(files[0].path.startsWith(SFX_DIR)).toBe(true)
    expect(files[0].path.endsWith('.wav')).toBe(true)
  })

  test('two blocks typing the same thing share one file', () => {
    // The path is a hash of the source and the speed, which is exactly what
    // the audio depends on, so there is nothing to stage twice.
    const p = project([editor(), editor({ at: 4 })])
    expect(typingFilesFor(p)).toHaveLength(1)
  })

  test('two blocks typing different things get one file each', () => {
    const p = project([editor(), editor({ at: 4, source: 'print("hi")' })])
    expect(typingFilesFor(p)).toHaveLength(2)
  })

  test('a staged path is one a placed sound asks for', () => {
    // The two have to agree: a sound naming a file nobody staged fails the
    // render, and a file nobody named is staged for nothing.
    const p = project([editor(), editor({ at: 4, source: 'print("hi")' })])
    const asked = new Set(
      withTypingSfx(p, timeline()).scenes.flatMap((s) => (s.sounds ?? []).map((x) => x.file)),
    )
    expect(new Set(typingFilesFor(p).map((f) => f.path))).toEqual(asked)
  })
})

describe('the work it is willing to do', () => {
  test('a huge cps does not buy a huge amount of synthesis', () => {
    // The seconds cap alone was not a bound on the work: each key costs a
    // fixed piece of synthesis, so MAX_SECONDS * cps scaled with cps.
    const started = Date.now()
    const bytes = typingWav('x'.repeat(500_000), 200)
    expect(Date.now() - started).toBeLessThan(5000)
    expect(bytes.length).toBeGreaterThan(44)
  })

  test('a project full of typing blocks is bounded in total', () => {
    // Per-block caps bound one block, not eighty of them, and every track is
    // held as bytes until the work folder is staged.
    const long = 'y'.repeat(4000)
    const blocks = Array.from({ length: 80 }, (_, i) =>
      editor({ at: i, source: `${long}${i}`, cps: 1 }),
    )
    const p = project(blocks)
    const files = typingFilesFor(p)
    expect(files.length).toBeLessThan(blocks.length)
    const bytes = files.reduce((n, f) => n + f.bytes.length, 0)
    expect(bytes).toBeLessThan(120_000_000)
  })

  test('what is dropped for budget is dropped by both halves', () => {
    // A sound naming a file nobody staged fails the render — the opposite of
    // what a budget is for.
    const long = 'y'.repeat(4000)
    const p = project(
      Array.from({ length: 80 }, (_, i) => editor({ at: i, source: `${long}${i}`, cps: 1 })),
    )
    const asked = new Set(
      withTypingSfx(p, timeline()).scenes.flatMap((s) => (s.sounds ?? []).map((x) => x.file)),
    )
    expect(new Set(typingFilesFor(p).map((f) => f.path))).toEqual(asked)
  })
})

describe('a block that is not really there', () => {
  test('an editor kept for another shape is silent in this one', () => {
    // The player never mounts it, so nothing types; the keys would be a scene
    // ticking away over an editor that is not on screen.
    const p = project([editor({ only: ['9:16'] })])
    expect(withTypingSfx(p, timeline(), '16:9').scenes[0].sounds ?? []).toEqual([])
    expect(typingFilesFor(p, '16:9')).toEqual([])
    expect(typingFilesFor(p, '9:16')).toHaveLength(1)
  })

  test('the keys stop when the editor exits', () => {
    // The mixer plays a file whole and applies no block exits, so a track
    // longer than the block outlives it on screen.
    const long = 'z'.repeat(40)
    const whole = typingWav(long, 2)
    const cut = typingWav(long, 2, 1)
    expect(cut.length).toBeLessThan(whole.length)
    expect(samples(cut).length / SR).toBeLessThan(1.3)
  })

  test('an exit changes the file, not just the placement', () => {
    // Two blocks with the same source and speed but different exits are two
    // different sounds, so they cannot share one staged file.
    const p = project([editor({ at: 0, out: 2 }), editor({ at: 4 })])
    expect(typingFilesFor(p)).toHaveLength(2)
  })

  test('an out before the block starts is not an exit', () => {
    const p = project([editor({ at: 5, out: 2 })])
    expect(typingFilesFor(p).map((f) => f.path)).toEqual([typingPath(SOURCE, DEFAULT_CPS)])
  })
})

describe('the budget is charged what the work costs', () => {
  test('an early exit means the keys past it are never synthesised', () => {
    // Not just dropped for falling outside the track: a block exiting after a
    // tenth of a second is charged a tenth of a second of budget, so work it
    // does beyond that is work the budget cannot see.
    const huge = 'q'.repeat(6000)
    const started = Date.now()
    const bytes = typingWav(huge, 200, 0.05)
    const took = Date.now() - started
    const whole = Date.now()
    typingWav(huge, 200)
    const wholeTook = Date.now() - whole
    expect(samples(bytes).length / SR).toBeLessThan(0.3)
    // The clipped one is a fraction of the work, not the same work thrown away.
    expect([took < 50, took < wholeTook].every(Boolean)).toBe(true)
  })
})
