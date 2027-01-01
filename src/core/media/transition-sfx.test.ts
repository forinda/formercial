import { describe, expect, test } from 'vitest'
import type { Timeline } from '@/core/project/timeline'
import { audioGraph } from './audio'
import { SFX_VOLUME } from './sfx'
import { sfxFilesFor, withTransitionSfx } from './transition-sfx'

const scene = (id: string, transition: string) => ({ id, transition })
const line = (...ids: string[]): Timeline => ({
  scenes: ids.map((id, i) => ({ id, start: i * 10, length: 10 })),
  total: ids.length * 10,
})

describe('the sound a cut gets for free', () => {
  test('every scene after the first is given its transition’s sound', () => {
    const out = withTransitionSfx(
      { sfx: true, scenes: [scene('a', 'fade'), scene('b', 'slide'), scene('c', 'zoom')] } as never,
      line('a', 'b', 'c'),
    )
    expect(out.scenes.map((s) => s.sounds?.[0]?.file)).toEqual([
      undefined,
      '.sfx/slide.wav',
      '.sfx/zoom.wav',
    ])
  })

  test('the first scene gets nothing, having nothing to be cut from', () => {
    const out = withTransitionSfx({ sfx: true, scenes: [scene('a', 'slide')] } as never, line('a'))
    expect(out.scenes[0].sounds).toBeUndefined()
  })

  test('the sound sits at the scene’s own start, so re-timing carries it along', () => {
    const out = withTransitionSfx(
      { sfx: true, scenes: [scene('a', 'cut'), scene('b', 'wipe')] } as never,
      line('a', 'b'),
    )
    expect(out.scenes[1].sounds?.[0]).toMatchObject({ at: 0, pan: 0, volume: SFX_VOLUME.wipe })
  })

  test('sfx: false leaves the timeline exactly as it was', () => {
    const before = line('a', 'b')
    expect(
      withTransitionSfx(
        { sfx: false, scenes: [scene('a', 'cut'), scene('b', 'slide')] } as never,
        before,
      ),
    ).toEqual(before)
  })

  test('a scene’s own sounds are kept, and keep their order', () => {
    const own = { file: 'media/ding.mp3', at: 1.5, volume: 1, pan: 0 }
    const before: Timeline = {
      scenes: [
        { id: 'a', start: 0, length: 10 },
        { id: 'b', start: 10, length: 10, sounds: [own] },
      ],
      total: 20,
    }
    const out = withTransitionSfx(
      { sfx: true, scenes: [scene('a', 'cut'), scene('b', 'flip')] } as never,
      before,
    )
    expect(out.scenes[1].sounds).toEqual([own, expect.objectContaining({ file: '.sfx/flip.wav' })])
  })

  test('a transition a plugin registered is passed over rather than guessed at', () => {
    // A plugin's transition has no sound in this build, and inventing one for
    // it would be worse than the silence: it would be the wrong sound.
    const out = withTransitionSfx(
      { sfx: true, scenes: [scene('a', 'cut'), scene('b', 'myorg/luma-wipe')] } as never,
      line('a', 'b'),
    )
    expect(out.scenes[1].sounds).toBeUndefined()
  })

  test('the files to stage are each named once, however many cuts use them', () => {
    const out = withTransitionSfx(
      {
        sfx: true,
        scenes: [scene('a', 'cut'), scene('b', 'slide'), scene('c', 'slide'), scene('d', 'zoom')],
      } as never,
      line('a', 'b', 'c', 'd'),
    )
    expect(sfxFilesFor(out).sort()).toEqual(['slide', 'zoom'])
  })

  test('a project sound named like a default is still the project’s own', () => {
    // The sharp case: a project may legitimately hold media/sfx/slide.wav. It
    // must still be read from the project and never overwritten by the
    // synthesised slide, and with sfx off nothing is generated at all.
    const mine = { file: 'media/sfx/slide.wav', at: 0, volume: 1, pan: 0 }
    const before: Timeline = {
      scenes: [{ id: 'a', start: 0, length: 10, sounds: [mine] }],
      total: 10,
    }
    expect(sfxFilesFor(before)).toEqual([])
    const out = withTransitionSfx({ sfx: false, scenes: [scene('a', 'slide')] } as never, before)
    expect(out.scenes[0].sounds).toEqual([mine])
    expect(sfxFilesFor(out)).toEqual([])
  })

  test('a generated sound never shares a path with one a project could author', () => {
    const out = withTransitionSfx(
      { sfx: true, scenes: [scene('a', 'cut'), scene('b', 'slide')] } as never,
      line('a', 'b'),
    )
    for (const s of out.scenes)
      for (const sound of s.sounds ?? []) expect(sound.file.startsWith('media/')).toBe(false)
  })
})

describe('the sound as ffmpeg finally sees it', () => {
  test('each cut’s sound is delayed to that cut, at its own level', () => {
    // The end of the road for this feature: whatever the timeline says, what
    // matters is the filter string the renderer actually runs.
    const out = withTransitionSfx(
      { sfx: true, scenes: [scene('a', 'cut'), scene('b', 'slide'), scene('c', 'zoom')] } as never,
      line('a', 'b', 'c'),
    )
    const { filter, inputs } = audioGraph(out)
    expect(inputs).toContain('.sfx/slide.wav')
    expect(inputs).toContain('.sfx/zoom.wav')
    // line() puts the scenes at 0, 10 and 20 seconds.
    expect(filter).toContain('adelay=10000:all=1')
    expect(filter).toContain('adelay=20000:all=1')
    expect(filter).toContain(`volume=${SFX_VOLUME.slide.toFixed(2)}`)
  })

  test('one read of a sound however many cuts use it', () => {
    const out = withTransitionSfx(
      {
        sfx: true,
        scenes: [scene('a', 'cut'), scene('b', 'slide'), scene('c', 'slide')],
      } as never,
      line('a', 'b', 'c'),
    )
    const { filter, inputs } = audioGraph(out)
    expect(inputs.filter((f) => f === '.sfx/slide.wav')).toHaveLength(1)
    // Two uses, so the decoded stream is split rather than the file reopened.
    expect(filter).toContain('asplit=2')
  })
})
