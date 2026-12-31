import { describe, expect, test } from 'vitest'
import { parseProject, starterProject, type Project } from '@/core/project/project'
import type { Timeline } from '@/core/project/timeline'
import { audioGraph } from './audio'
import { musicBeds } from './music'

const timeline: Timeline = {
  total: 30,
  scenes: [
    { id: 'intro', start: 0, length: 6 },
    { id: 'body', start: 6, length: 18 },
    { id: 'outro', start: 24, length: 6 },
  ],
}

const withMusic = (music: unknown): Project['music'] =>
  parseProject({ ...starterProject('M'), music } as never).music

describe('where each piece of music plays', () => {
  test('one track, written the old way, is the bed under everything', () => {
    const beds = musicBeds(withMusic({ file: 'media/bed.mp3' }), timeline)
    expect(beds).toHaveLength(1)
    expect(beds[0]).toMatchObject({ from: 0, to: 30, fadeIn: 0, fadeOut: 0 })
  })

  test('a cue can name the scene it belongs to, at either end', () => {
    const beds = musicBeds(
      withMusic([
        { file: 'media/a.mp3', to: 'intro' },
        { file: 'media/b.mp3', from: 'body' },
      ]),
      timeline,
    )
    expect(beds[0]).toMatchObject({ from: 0, to: 6 })
    expect(beds[1]).toMatchObject({ from: 6, to: 30 })
  })

  test('a scene that no longer exists falls back rather than failing the render', () => {
    // Renaming a scene should cost a cue its placement, not the whole video.
    const beds = musicBeds(withMusic([{ file: 'media/a.mp3', from: 'gone' }]), timeline)
    expect(beds[0]).toMatchObject({ from: 0, to: 30 })
  })

  test('seconds work too, and are kept inside the video', () => {
    const beds = musicBeds(withMusic([{ file: 'media/a.mp3', from: 4, to: 900 }]), timeline)
    expect(beds[0]).toMatchObject({ from: 4, to: 30 })
  })

  test('a cue with nothing left of it is dropped', () => {
    expect(musicBeds(withMusic([{ file: 'media/a.mp3', from: 10, to: 10 }]), timeline)).toEqual([])
  })

  test('a cue in the middle fades itself; one at the edges leaves it to the master', () => {
    // The whole mix is already faded in and out: a second fade under the first
    // only makes the opening quieter.
    const [middle] = musicBeds(withMusic([{ file: 'media/a.mp3', from: 8, to: 20 }]), timeline)
    expect(middle!.fadeIn).toBeGreaterThan(0)
    expect(middle!.fadeOut).toBeGreaterThan(0)
    const [edge] = musicBeds(withMusic([{ file: 'media/a.mp3' }]), timeline)
    expect(edge).toMatchObject({ fadeIn: 0, fadeOut: 0 })
  })

  test('a short sting is not mostly fade', () => {
    const [sting] = musicBeds(withMusic([{ file: 'media/s.mp3', from: 10, to: 11.2 }]), timeline)
    expect(sting!.fadeIn).toBeLessThanOrEqual(1.2 / 3)
  })

  test('and what the project asks for wins over any of that', () => {
    const [bed] = musicBeds(withMusic([{ file: 'media/a.mp3', fadeIn: 4, fadeOut: 0 }]), timeline)
    expect(bed).toMatchObject({ fadeIn: 4, fadeOut: 0 })
  })
})

describe('the graph the cues build', () => {
  const voiced: Timeline = {
    total: 30,
    scenes: [
      { id: 'intro', start: 0, length: 6, clip: { path: 'voice/intro.mp3', seconds: 5 } },
      { id: 'body', start: 6, length: 24 },
    ],
  }

  test('one bed over the whole video is the graph it always was', () => {
    const before = audioGraph(voiced, { input: 2, volume: 0.25, duck: 0.35 })
    const asList = audioGraph(voiced, [{ input: 2, volume: 0.25, duck: 0.35 }])
    expect(asList.filter).toBe(before.filter)
  })

  test('two cues are delayed to their places and mixed before the ducker', () => {
    const { filter } = audioGraph(voiced, [
      { input: 2, volume: 0.3, duck: 0.35, from: 0, to: 6, fadeOut: 1 },
      { input: 3, volume: 0.2, duck: 0.35, from: 6, to: 30, fadeIn: 1 },
    ])
    expect(filter).toContain('adelay=0:all=1[cue0]')
    expect(filter).toContain('adelay=6000:all=1[cue1]')
    expect(filter).toContain('amix=inputs=2:normalize=0:duration=longest[beds]')
    // One key and one compressor for the lot: two cues that overlap duck
    // together rather than each ducking what the other just ducked.
    expect(filter.match(/sidechaincompress/g)).toHaveLength(1)
  })

  test('each cue is trimmed to its own length and fades inside it', () => {
    const { filter } = audioGraph(voiced, [
      { input: 2, volume: 0.3, duck: 0, from: 10, to: 18, fadeIn: 1, fadeOut: 2 },
    ])
    expect(filter).toContain('atrim=0:8.000')
    expect(filter).toContain('afade=t=in:st=0:d=1.000')
    expect(filter).toContain('afade=t=out:st=6.000:d=2.000')
  })

  test('cues under no voice at all still get laid in', () => {
    const silent: Timeline = { total: 20, scenes: [{ id: 's', start: 0, length: 20 }] }
    const { filter } = audioGraph(silent, [
      { input: 1, volume: 0.5, duck: 0.35, from: 2, to: 10, fadeIn: 1, fadeOut: 1 },
    ])
    expect(filter).toContain('adelay=2000:all=1[cue0]')
    expect(filter).not.toContain('sidechaincompress')
    expect(filter).toContain('[aout]')
  })

  test('a cue made of several copies keeps its own crossfade labels', () => {
    const { filter } = audioGraph(voiced, [
      { input: 2, volume: 0.3, duck: 0.35, copies: 2, overlap: 2, from: 0, to: 10, fadeOut: 1 },
      { input: 4, volume: 0.3, duck: 0.35, copies: 2, overlap: 2, from: 10, to: 30, fadeIn: 1 },
    ])
    // Two beds built from four inputs, and neither takes the other's stream.
    expect(filter).toContain('[bedsrcm0]')
    expect(filter).toContain('[bedsrcm1]')
    expect(filter).toContain('[2:a]')
    expect(filter).toContain('[5:a]')
  })
})
