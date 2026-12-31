// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { parseProject, shownIn, starterProject, type Project } from '@/core/project/project'
import { resolveTimeline } from '@/core/project/timeline'
import { createPlayer, sceneNeeds } from './player'

const project = (scenes: unknown[]): Project => parseProject({ ...starterProject('T'), scenes })

const wideOnly = () =>
  project([
    { id: 's1', kind: 'blocks', minSeconds: 3, caption: 'Everywhere', blocks: [] },
    {
      id: 'wide',
      kind: 'blocks',
      minSeconds: 6,
      caption: 'Only on the wide one',
      only: ['16:9'],
      blocks: [],
    },
    { id: 's3', kind: 'blocks', minSeconds: 3, caption: 'Everywhere too', blocks: [] },
  ])

describe('a scene kept for one format', () => {
  test('is in that format and nowhere else', () => {
    const p = wideOnly()
    const ids = (f?: '16:9' | '9:16') =>
      resolveTimeline(p, {}, sceneNeeds, f).scenes.map((s) => s.id)
    expect(ids('16:9')).toEqual(['s1', 'wide', 's3'])
    expect(ids('9:16')).toEqual(['s1', 's3'])
    // And asked for in the abstract — the editor's own board — every scene counts.
    expect(ids()).toEqual(['s1', 'wide', 's3'])
  })

  test('and the video closes up around it rather than holding dead air', () => {
    const p = wideOnly()
    const tall = resolveTimeline(p, {}, sceneNeeds, '9:16')
    const wide = resolveTimeline(p, {}, sceneNeeds, '16:9')
    expect(tall.total).toBeLessThan(wide.total)
    // The scene after it starts where the skipped one would have.
    expect(tall.scenes[1]!.start).toBe(tall.scenes[0]!.start + tall.scenes[0]!.length)
  })
})

describe('a block kept for one format', () => {
  const withBlock = () =>
    project([
      {
        id: 's1',
        kind: 'blocks',
        minSeconds: 0,
        caption: '',
        blocks: [
          { type: 'text', text: 'Everywhere' },
          { type: 'text', at: 8, text: 'Only on the wide one', only: ['16:9'] },
        ],
      },
    ])

  test('asks the other formats for no time at all', () => {
    const p = withBlock()
    const scene = p.scenes[0]!
    expect(sceneNeeds(scene, 1, '16:9')).toBeGreaterThan(8)
    expect(sceneNeeds(scene, 1, '9:16')).toBeLessThan(8)
  })

  test('and is not mounted there — not hidden, not built at all', () => {
    const p = withBlock()
    const mounted = (format: '16:9' | '9:16') => {
      const host = document.createElement('div')
      const timeline = resolveTimeline(p, {}, sceneNeeds, format)
      const player = createPlayer(host, p, timeline, format, { trusted: false })
      player.frame(0.5)
      const blocks = [...host.querySelectorAll('[data-scene]')].flatMap((s) => [
        ...(s.shadowRoot?.querySelectorAll('.block') ?? []),
      ])
      const html = blocks.map((b) => b.innerHTML).join(' ')
      player.destroy()
      return { count: blocks.length, html }
    }
    // Both blocks exist on the wide frame; only the one that belongs to every
    // format is built on the tall one. An element hidden with CSS would still
    // be here, and would still have loaded whatever it loads.
    expect(mounted('16:9').count).toBe(2)
    expect(mounted('9:16').count).toBe(1)
    expect(mounted('9:16').html).toContain('Everywhere')
    expect(mounted('9:16').html).not.toContain('Only on the wide one')
  })

  test('a scene whose only block belongs elsewhere still runs for its own minimum', () => {
    // It is a scene with nothing in it, not a scene of negative length.
    const p = project([
      {
        id: 's1',
        kind: 'blocks',
        minSeconds: 2,
        caption: '',
        blocks: [{ type: 'text', text: 'Wide', only: ['16:9'] }],
      },
    ])
    expect(sceneNeeds(p.scenes[0]!, 1, '9:16')).toBe(0)
    expect(resolveTimeline(p, {}, sceneNeeds, '9:16').scenes[0]!.length).toBe(2)
  })
})

describe('the rule itself', () => {
  test('nothing said means every format', () => {
    expect(shownIn({}, '9:16')).toBe(true)
  })

  test('and no format asked for means nothing is filtered out', () => {
    expect(shownIn({ only: ['16:9'] })).toBe(true)
  })

  test('otherwise it is shown where it says', () => {
    expect(shownIn({ only: ['16:9', '1:1'] }, '1:1')).toBe(true)
    expect(shownIn({ only: ['16:9', '1:1'] }, '9:16')).toBe(false)
  })
})
