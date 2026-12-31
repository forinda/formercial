import { describe, expect, test } from 'vitest'
import { audioGraph } from '@/core/media/audio'
import { parseProject, starterProject, type Project } from './project'
import { toSrt } from '@/core/media/srt'
import { resolveTimeline } from './timeline'

export const proj = (scenes: { id: string; minSeconds: number; caption?: string }[]): Project =>
  parseProject({
    ...starterProject('T'),
    scenes: scenes.map((s) => ({
      kind: 'blocks',
      blocks: [],
      caption: `Caption ${s.id.toUpperCase()}`,
      ...s,
    })),
  })

const two = () =>
  resolveTimeline(
    proj([
      { id: 'a', minSeconds: 4 },
      { id: 'b', minSeconds: 4 },
    ]),
    { a: { path: 'voice/a.tts.mp3', seconds: 6.04 } },
    () => 5,
  )

describe('timeline', () => {
  test('the pause after speech is the project setting, and also shortens reading time', () => {
    const base = proj([{ id: 'a', minSeconds: 0 }])
    const clip = { a: { path: 'voice/a.mp3', seconds: 4 } }
    const needs = (_: unknown, read = 1) => 2 + read
    expect(resolveTimeline(base, clip, needs).total).toBe(5.3)
    const tight = { ...base, pauseSeconds: 0.3 }
    expect(resolveTimeline(tight, clip, needs).total).toBe(4.3)
    // Drawing longer than the voice sets the length, with only the short pause after it.
    expect(resolveTimeline(tight, { a: { path: 'voice/a.mp3', seconds: 1 } }, needs).total).toBe(
      2.3,
    )
    // With no voice there's nothing to explain it, so the full reading time stays.
    expect(resolveTimeline(tight, {}, needs).total).toBe(3)
  })

  test('scene length is the longest of min, needs and clip + 1.3', () => {
    const t = two()
    expect(t.scenes.map((s) => [s.start, s.length])).toEqual([
      [0, 7.4],
      [7.4, 5],
    ])
    expect(t.total).toBe(12.4)
    expect(t.scenes[0].clip).toEqual({ path: 'voice/a.tts.mp3', seconds: 6.04 })
  })

  test('starts stay exact over many scenes', () => {
    const scenes = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, minSeconds: 0.1 }))
    const t = resolveTimeline(proj(scenes), {}, () => 0)
    expect(t.scenes[29].start).toBe(2.9)
    expect(t.total).toBe(3)
  })
})

describe('srt', () => {
  test('srt cue ends with the clip, not the scene', () => {
    const p = proj([
      { id: 'a', minSeconds: 4 },
      { id: 'b', minSeconds: 4 },
    ])
    const srt = toSrt(p, two())
    expect(srt).toContain('1\n00:00:00,000 --> 00:00:06,040\nCaption A')
    expect(srt).toContain('2\n00:00:07,400 --> 00:00:12,400\nCaption B')
  })
})

describe('audioGraph', () => {
  test('audio graph delays each clip to its scene start', () => {
    const t = resolveTimeline(
      proj([
        { id: 'a', minSeconds: 4 },
        { id: 'b', minSeconds: 4 },
      ]),
      { a: { path: 'voice/a.mp3', seconds: 2 }, b: { path: 'voice/b.mp3', seconds: 2 } },
      () => 0,
    )
    const g = audioGraph(t)
    expect(g.inputs).toEqual(['voice/a.mp3', 'voice/b.mp3'])
    expect(g.filter).toContain('adelay=0:all=1[v0]')
    expect(g.filter).toContain('adelay=4000:all=1[v1]')
    // apad: the picture holds on after the last clip, and the sound goes with it.
    expect(g.filter).toContain('amix=inputs=2:normalize=0,apad,')
    expect(g.filter).toMatch(/\[aout\]$/)
  })

  test('music is ducked by the voice', () => {
    const g = audioGraph(two(), { input: 2, volume: 0.25, duck: 0.35 })
    expect(g.filter).toMatch(/\[2:a\]volume=0\.25/)
    expect(g.filter).toMatch(/sidechaincompress/)
    expect(g.filter).toMatch(/\[aout\]$/)
  })

  test('no clips and no music still gives a graph: the room tone', () => {
    // It used to give none, and the picture carried an exactly silent track.
    const g = audioGraph(resolveTimeline(proj([{ id: 'a', minSeconds: 1 }]), {}, () => 0))
    expect(g.inputs).toEqual([])
    expect(g.filter).toContain('anoisesrc=color=pink')
  })
})

describe('a silent hold at each end', () => {
  const padded = (lead: number, tail: number) =>
    parseProject({
      ...proj([
        { id: 'a', minSeconds: 2 },
        { id: 'b', minSeconds: 2 },
      ]),
      leadSeconds: lead,
      tailSeconds: tail,
    })
  const resolve = (p: Project) =>
    resolveTimeline(
      p,
      { a: { path: 'a.mp3', seconds: 1 }, b: { path: 'b.mp3', seconds: 1 } },
      () => 0,
    )

  test('the lead pushes every scene and the tail only the total', () => {
    const plain = resolve(padded(0, 0))
    const held = resolve(padded(1, 1.5))
    expect(held.scenes[0]!.start).toBe(1)
    expect(held.scenes[1]!.start).toBe(plain.scenes[1]!.start + 1)
    // Scene lengths are untouched: the hold is time around them, not inside.
    expect(held.scenes.map((s) => s.length)).toEqual(plain.scenes.map((s) => s.length))
    expect(held.total).toBe(plain.total + 2.5)
  })

  test('the sound moves with the picture', () => {
    // Every clip is delayed by its scene's start, so scene one's voice began on
    // frame 0, under the opening fade. It now waits out the hold with it.
    expect(audioGraph(resolve(padded(0, 0))).filter).toContain('adelay=0:all=1[v0]')
    expect(audioGraph(resolve(padded(1, 0))).filter).toContain('adelay=1000:all=1[v0]')
  })

  test('both default to nothing, so no project moves until it asks', () => {
    const p = proj([{ id: 'a', minSeconds: 2 }])
    expect(p.leadSeconds).toBe(0)
    expect(p.tailSeconds).toBe(0)
    expect(resolve(p).scenes[0]!.start).toBe(0)
  })
})

describe('what a sound may point at', () => {
  const sounds = (file: string) =>
    parseProject({
      version: 1,
      name: 'x',
      formats: ['16:9'],
      voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
      theme: {
        colors: {
          bg: '#000',
          panel: '#000',
          line: '#000',
          fg: '#fff',
          muted: '#fff',
          accent: '#fff',
          good: '#fff',
          bad: '#fff',
        },
        fonts: { display: 'A', body: 'B', mono: 'C' },
      },
      scenes: [
        {
          id: 's',
          kind: 'blocks',
          caption: '',
          blocks: [{ type: 'headline', text: 'x' }],
          sounds: [{ file }],
        },
      ],
    })

  test('an audio file under media/ is fine', () => {
    for (const name of ['media/whoosh.mp3', 'media/sfx/tick.wav', 'media/hit.ogg'])
      expect(() => sounds(name), name).not.toThrow()
  })

  test('it cannot name whatever else is in the project', () => {
    // Pinned the same way as every other path a project carries. Traversal is
    // blocked twice over already - the storage key refuses `..` and the work
    // folder refuses anything resolving outside itself - but unpinned this
    // could still hand any file in the project to ffmpeg as audio.
    expect(() => sounds('project.json')).toThrow(/audio file under media\//)
    expect(() => sounds('voice/a.rec.webm')).toThrow(/audio file under media\//)
    expect(() => sounds('media/robot.glb')).toThrow(/audio file under media\//)
    expect(() => sounds('../other/project.json')).toThrow(/audio file under media\//)
  })
})
