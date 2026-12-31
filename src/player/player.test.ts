// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { parseProject, starterProject, type Project } from '@/core/project/project'
import { resolveTimeline, type Clip } from '@/core/project/timeline'
import { ArrayStepsSchema, StackStepsSchema } from '@/core/project/project'
import { arrayTextScale, arrayView, doodleTimes, editorView, stackView } from './blocks'
import { createPlayer, sceneNeeds } from './player'

const project = (scenes: unknown[]): Project => parseProject({ ...starterProject('T'), scenes })

const scenes = [
  {
    id: 's1',
    kind: 'blocks',
    minSeconds: 5,
    caption: 'First',
    blocks: [
      { type: 'headline', text: 'One schema.', accent: 'schema' },
      { type: 'code', at: 1, cps: 10, lang: 'ts', source: 'const users = table("users", {})' },
    ],
  },
  {
    id: 's2',
    kind: 'blocks',
    minSeconds: 5,
    caption: 'Second',
    blocks: [{ type: 'text', text: 'Two' }],
  },
]

function mount(p: Project, clips: Record<string, Clip> = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  const timeline = resolveTimeline(p, clips, sceneNeeds)
  return { host, timeline, player: createPlayer(host, p, timeline, '16:9', { trusted: true }) }
}

// Shadow roots aren't in innerHTML: serialize each scene's root too.
const snapshot = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>('[data-scene]')]
    .map((s) => `${s.dataset.scene}|${s.getAttribute('style')}|${s.shadowRoot!.innerHTML}`)
    .join('\n')

const live = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>('[data-scene]')]
    .filter((s) => s.dataset.live === 'true')
    .map((s) => s.dataset.scene)

describe('player', () => {
  test('same t gives the same DOM', () => {
    const a = mount(project(scenes))
    const b = mount(project(scenes))
    b.player.frame(1.1)
    a.player.frame(7.3)
    b.player.frame(7.3)
    expect(snapshot(a.host)).toBe(snapshot(b.host))
  })

  test('only the scene covering t is visible', () => {
    const { host, player, timeline } = mount(project(scenes))
    player.frame(1)
    expect(live(host)).toEqual(['s1'])
    player.frame(timeline.scenes[1].start + 0.5)
    expect(live(host)).toEqual(['s2'])
  })

  test('typing shows floor((local - at) * cps) characters', () => {
    const { host, player } = mount(project(scenes))
    player.frame(2.5)
    const s1 = host.querySelector<HTMLElement>('[data-scene="s1"]')!.shadowRoot!
    expect(s1.querySelector('.typed')!.textContent).toHaveLength(15)
  })

  test('custom scene error is contained', () => {
    const p = project([
      scenes[1],
      {
        id: 'c',
        kind: 'custom',
        caption: '',
        script: 'export function draw() { throw new Error("boom") }',
      },
      { id: 'n', kind: 'custom', caption: '', script: 'const x = 1' },
    ])
    const { host, player, timeline } = mount(p)
    player.frame(timeline.scenes[1].start + 0.1)
    player.frame(timeline.scenes[2].start + 0.1)
    expect(player.errors.get('c')?.message).toBe('boom')
    expect(player.errors.get('n')?.message).toMatch(/draw/)
    player.frame(0.5)
    expect(live(host)).toEqual(['s2'])
    const c = host.querySelector<HTMLElement>('[data-scene="c"]')!.shadowRoot!
    expect(c.querySelector('.scene-error')!.textContent).toContain('boom')
  })

  test('a custom scene draws from t', () => {
    const p = project([
      {
        id: 'c',
        kind: 'custom',
        caption: '',
        html: '<p id="n"></p>',
        script:
          'export function draw(t, ctx) { ctx.root.getElementById("n").textContent = t.toFixed(1) + "/" + ctx.width }',
      },
    ])
    const { host, player } = mount(p)
    player.frame(1.25)
    const c = host.querySelector<HTMLElement>('[data-scene="c"]')!.shadowRoot!
    expect(c.getElementById('n')!.textContent).toBe('1.3/1920')
  })

  test('sceneNeeds covers the slowest block', () => {
    const [scene] = project([
      {
        id: 'a',
        kind: 'blocks',
        caption: '',
        blocks: [
          { type: 'text', text: 'x' },
          { type: 'code', at: 2, source: 'x'.repeat(68) },
        ],
      },
    ]).scenes
    expect(sceneNeeds(scene)).toBe(5)
  })

  test('captions show only during the clip', () => {
    const { host, player } = mount(project(scenes), {
      s1: { path: 'voice/s1.tts.mp3', seconds: 2 },
    })
    const caption = host.querySelector<HTMLElement>('[data-caption]')!
    player.frame(1)
    expect(caption.hidden).toBe(false)
    expect(caption.textContent).toBe('First')
    player.frame(2.1)
    expect(caption.hidden).toBe(true)
  })

  test('an untrusted project does not run custom scenes', () => {
    const p = project([
      {
        id: 'c',
        kind: 'custom',
        caption: '',
        html: '<img src=x onerror="window.ran = true"><p id="n"></p>',
        css: '</style><img src=x onerror="window.ran = true">',
        script: 'window.ran = true; export function draw() {}',
      },
    ])
    const host = document.createElement('div')
    document.body.append(host)
    const timeline = resolveTimeline(p, {}, sceneNeeds)
    const player = createPlayer(host, p, timeline, '16:9')
    player.frame(0.5)
    expect((window as { ran?: boolean }).ran).toBeUndefined()
    const c = host.querySelector<HTMLElement>('[data-scene="c"]')!.shadowRoot!
    expect(c.getElementById('n')).toBeNull()
    expect(c.querySelector('.scene-locked')!.textContent).toMatch(/trust/i)
  })

  test('custom css cannot break out of its style element', () => {
    const p = project([
      {
        id: 'c',
        kind: 'custom',
        caption: '',
        css: '</style><b id="out">x</b>',
        script: 'export function draw() {}',
      },
    ])
    const { host, player } = mount(p)
    player.frame(0.5)
    const c = host.querySelector<HTMLElement>('[data-scene="c"]')!.shadowRoot!
    expect(c.getElementById('out')).toBeNull()
  })

  test('stored fonts are declared for the stage', () => {
    const base = project([scenes[1]])
    const p = {
      ...base,
      theme: {
        ...base.theme,
        fonts: {
          ...base.theme.fonts,
          files: [{ family: 'Unbounded', weight: 800, path: 'media/fonts/unbounded-800.woff2' }],
        },
      },
    }
    const host = document.createElement('div')
    document.body.append(host)
    createPlayer(host, p, resolveTimeline(p, {}, sceneNeeds), '16:9', {
      fileUrl: (path) => `/files/${path}`,
    })
    expect(host.querySelector('style')!.textContent).toContain(
      "src: url('/files/media/fonts/unbounded-800.woff2')",
    )
  })

  test('an icon block uses project files, and a failed image is an error', async () => {
    const p = project([
      {
        id: 'a',
        kind: 'blocks',
        minSeconds: 1,
        caption: '',
        spoken: '',
        blocks: [{ type: 'icon', size: 8, items: [{ path: 'media/icons/x.svg', label: 'X' }] }],
      },
    ])
    const host = document.createElement('div')
    document.body.append(host)
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('nope'))
    const player = createPlayer(host, p, resolveTimeline(p, {}, sceneNeeds), '16:9', {
      fileUrl: (path) => `/files/${path}`,
    })
    const root = host.querySelector<HTMLElement>('[data-scene="a"]')!.shadowRoot!
    expect(root.querySelector('img')!.getAttribute('src')).toBe('/files/media/icons/x.svg')
    await player.loaded()
    expect(player.errors.get('media/icons/x.svg')?.message).toMatch(/can't load/)
  })

  test('locked custom scenes are listed, so a render can refuse them', () => {
    const p = project([
      scenes[1],
      { id: 'c', kind: 'custom', caption: '', script: 'export function draw() {}' },
    ])
    const host = document.createElement('div')
    document.body.append(host)
    const player = createPlayer(host, p, resolveTimeline(p, {}, sceneNeeds), '16:9')
    expect(player.locked).toEqual(['c'])
  })

  test('the stage and caption carry the classes their stylesheet styles', () => {
    const { host } = mount(project(scenes))
    const css = host.querySelector('style')!.textContent!
    const stage = host.querySelector<HTMLElement>('[data-format]')!
    const caption = host.querySelector<HTMLElement>('[data-caption]')!
    expect(css).toContain(`.${stage.className} {`)
    expect(css).toContain(`.${caption.className} {`)
  })
})

describe('doodle block', () => {
  const doodle = (strokes: unknown[], extra = {}) =>
    project([
      {
        id: 'd',
        kind: 'blocks',
        minSeconds: 1,
        caption: '',
        blocks: [{ type: 'doodle', strokes, ...extra }],
      },
    ])
  const parts = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-scene]')!.shadowRoot!

  test('items run in order, unless one says when, and the scene waits for them', () => {
    const p = doodle([
      { d: 'M0 0 H10', seconds: 2 },
      { text: 'hi', x: 0, y: 0, seconds: 1 },
      { d: 'M0 0 H10', at: 10, seconds: 1 },
    ])
    const block = p.scenes[0].kind === 'blocks' ? p.scenes[0].blocks[0] : null
    expect(doodleTimes((block as unknown as { strokes: never }).strokes)).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 3 },
      { start: 10, end: 11 },
    ])
    expect(sceneNeeds(p.scenes[0])).toBeGreaterThanOrEqual(11)
  })

  test('a line draws from its start, and a label writes itself', () => {
    const { host, player } = mount(
      doodle([
        { d: 'M0 0 H10', seconds: 2 },
        { text: 'abcd', x: 0, y: 0, seconds: 2 },
      ]),
    )
    player.frame(1)
    const root = parts(host)
    expect(root.querySelector('path[pathLength]')!.getAttribute('stroke-dashoffset')).toBe('0.5')
    expect(root.querySelector('text')!.textContent).toBe('')
    player.frame(3)
    expect(root.querySelector('text')!.textContent).toBe('ab')
    player.frame(4)
    expect(root.querySelector('text')!.textContent).toBe('abcd')
  })

  test('an item with an exit fades away, and is not left standing', () => {
    // The strict schemas accept `out` on an item; before this nothing read it,
    // so a drawing that explains a thing in parts kept every part on screen.
    const { host, player } = mount(
      doodle([
        { d: 'M0 0 H10', seconds: 1, out: 2 },
        { text: 'gone', x: 0, y: 0, seconds: 1, out: 2 },
      ]),
    )
    const root = parts(host)
    player.frame(1.5)
    expect(root.querySelector('path[pathLength]')!.getAttribute('opacity')).toBe('1')
    expect(root.querySelector('text')!.getAttribute('opacity')).toBe('1')
    player.frame(2.5)
    expect(Number(root.querySelector('path[pathLength]')!.getAttribute('opacity'))).toBe(0)
    expect(Number(root.querySelector('text')!.getAttribute('opacity'))).toBe(0)
    // Hidden as well as transparent, so nothing of it is hit-tested or drawn.
    expect(root.querySelector('path[pathLength]')!.getAttribute('visibility')).toBe('hidden')
  })

  test('only a mono label gets the mono font', () => {
    const { host } = mount(
      doodle([
        { text: 'note', x: 0, y: 0 },
        { text: 'git status', x: 0, y: 60, mono: true },
      ]),
    )
    const labels = parts(host).querySelectorAll('text')
    expect(labels[0].classList.contains('doodle-mono')).toBe(false)
    expect(labels[1].classList.contains('doodle-mono')).toBe(true)
  })

  test('a fill fades in up to its opacity', () => {
    const { host, player } = mount(
      doodle([{ d: 'M0 0 H10', seconds: 2, fill: 'accent', fillOpacity: 0.5 }]),
    )
    player.frame(1)
    const fill = parts(host).querySelector('path[fill="var(--accent)"]')!
    expect(fill.getAttribute('opacity')).toBe('0.25')
    player.frame(2)
    expect(fill.getAttribute('opacity')).toBe('0.5')
  })

  test('the same time draws the same frame, whatever came before', () => {
    const strokes = [
      { d: 'M0 0 H10', seconds: 1, flow: { count: 3, speed: 5 } },
      { text: 'abc', x: 0, y: 0 },
    ]
    const a = mount(doodle(strokes))
    a.player.frame(0.5)
    const b = mount(doodle(strokes))
    b.player.frame(5)
    b.player.frame(0.5)
    expect(snapshot(a.host)).toBe(snapshot(b.host))
  })

  test('9:16 draws its tall art, other formats the wide one, on one timeline', () => {
    const p = doodle([{ text: 'wide', x: 0, y: 0, seconds: 1 }], {
      tall: { strokes: [{ text: 'tall', x: 0, y: 0, seconds: 9 }] },
    })
    expect(sceneNeeds(p.scenes[0])).toBeGreaterThanOrEqual(9)
    const timeline = resolveTimeline(p, {}, sceneNeeds)
    const words = (format: '16:9' | '9:16') => {
      const host = document.createElement('div')
      const player = createPlayer(host, p, timeline, format, { trusted: true })
      player.frame(9)
      return parts(host).querySelector('text')!.textContent
    }
    expect(words('16:9')).toBe('wide')
    expect(words('9:16')).toBe('tall')
  })

  test('the wobble bends lines but not labels', () => {
    const { host, player } = mount(
      doodle([
        { d: 'M0 0 H10', seconds: 0 },
        { text: 'abc', x: 0, y: 0, seconds: 0 },
      ]),
    )
    player.frame(1)
    const root = parts(host)
    expect(root.querySelector('path[pathLength]')!.closest('[filter]')).not.toBeNull()
    expect(root.querySelector('text')!.closest('[filter]')).toBeNull()
  })

  test('a label is text, never markup', () => {
    const { host, player } = mount(doodle([{ text: '<img src=x onerror=alert(1)>', x: 0, y: 0 }]))
    player.frame(5)
    expect(parts(host).querySelector('img')).toBeNull()
  })

  test('a strange viewBox or an unknown field is refused', () => {
    expect(() => doodle([], { viewBox: '"><script>' })).toThrow()
    expect(() => doodle([{ d: 'M0 0', onclick: 'x' }])).toThrow()
  })
})

describe('transitions', () => {
  const two = (transition: string, extra = {}) =>
    project([
      {
        id: 'a',
        kind: 'blocks',
        minSeconds: 2,
        caption: '',
        blocks: [{ type: 'text', text: 'A' }],
      },
      {
        id: 'b',
        kind: 'blocks',
        minSeconds: 2,
        caption: '',
        transition,
        blocks: [{ type: 'text', text: 'B' }],
        ...extra,
      },
    ])
  const scenesOf = (host: HTMLElement) => ({
    a: host.querySelector<HTMLElement>('[data-scene="a"]')!,
    b: host.querySelector<HTMLElement>('[data-scene="b"]')!,
  })

  test('a flip keeps the old scene on top until it has turned away', () => {
    const { host, player, timeline } = mount(two('flip'))
    player.frame(timeline.scenes[1].start + 0.2)
    const { a, b } = scenesOf(host)
    expect(a.style.visibility).toBe('visible')
    expect(Number(a.style.zIndex)).toBeGreaterThan(Number(b.style.zIndex))
    player.frame(timeline.scenes[1].start + 1.5)
    expect(a.style.visibility).toBe('hidden')
    expect(b.style.clipPath).toBe('')
  })

  test('a reveal keeps the new scene on top, and clears its clip when done', () => {
    const { host, player, timeline } = mount(two('iris'))
    player.frame(timeline.scenes[1].start + 0.1)
    const { a, b } = scenesOf(host)
    expect(Number(b.style.zIndex)).toBeGreaterThan(Number(a.style.zIndex))
    expect(b.style.clipPath).toContain('circle')
    player.frame(timeline.scenes[1].start + 1)
    expect(b.style.clipPath).toBe('')
  })

  test('transitionSeconds sets how long it lasts', () => {
    const { host, player, timeline } = mount(two('wipe', { transitionSeconds: 2 }))
    player.frame(timeline.scenes[1].start + 1.5)
    expect(scenesOf(host).a.style.visibility).toBe('visible')
    player.frame(timeline.scenes[1].start + 2)
    expect(scenesOf(host).a.style.visibility).toBe('hidden')
  })

  test('the first scene has nothing to turn away from, and just appears', () => {
    const p = project([
      { id: 'a', kind: 'blocks', minSeconds: 2, caption: '', transition: 'flip', blocks: [] },
    ])
    const { host, player } = mount(p)
    player.frame(0.1)
    expect(scenesOf(host).a.style.visibility).toBe('visible')
    expect(scenesOf(host).a.style.clipPath).toBe('')
  })

  test('the same moment draws the same frame, whatever came before', () => {
    const a = mount(two('blinds'))
    const b = mount(two('blinds'))
    const at = a.timeline.scenes[1].start + 0.4
    a.player.frame(at)
    b.player.frame(9)
    b.player.frame(at)
    expect(snapshot(a.host)).toBe(snapshot(b.host))
  })
})

describe('editor block', () => {
  const source = ['a', 'b', 'c', 'd', 'e'].join('\n')

  test('stays still until typing passes the last row', () => {
    expect(editorView(source, 3, 1, 5).scroll).toBe(0)
  })

  test('scrolls one row per line past the view, and ends with the last line shown', () => {
    expect(editorView(source, 3, 1, 7).scroll).toBe(1)
    const end = editorView(source, 3, 1, 100)
    expect(end.scroll).toBe(end.lines - 3)
  })

  test('has room for a new line by the time the caret reaches it', () => {
    expect(editorView(source, 3, 1, 6)).toMatchObject({ line: 3, scroll: 1 })
  })

  test('reports the line and column of the caret', () => {
    expect(editorView(source, 3, 1, 3)).toMatchObject({ typed: 3, line: 1, col: 1 })
  })
})

describe('array block', () => {
  const block = (steps: unknown[]) =>
    ({
      type: 'array',
      values: [5, 1, 4],
      steps: (steps as { seconds?: number }[]).map((s) => ({ seconds: 1, ...s })),
      count: true,
    }) as never
  const xs = (b: never, t: number) => arrayView(b, t).items.map((it) => it.x)

  test("a swap ends with the two items in each other's slots", () => {
    const b = block([{ do: 'swap', a: 0, b: 1 }])
    expect(xs(b, 0)).toEqual([0, 1, 2])
    expect(xs(b, 0.5)).toEqual([0.5, 0.5, 2])
    expect(xs(b, 1)).toEqual([1, 0, 2])
  })

  test('slots follow the items, so a later step moves the right one', () => {
    const b = block([
      { do: 'swap', a: 0, b: 1 },
      { do: 'swap', a: 1, b: 2 },
    ])
    expect(xs(b, 2)).toEqual([2, 0, 1])
  })

  test('lift, shift and drop act like inserting a card', () => {
    const b = block([
      { do: 'lift', a: 1 },
      { do: 'shift', a: 0, b: 1 },
      { do: 'drop', a: 0 },
    ])
    expect(arrayView(b, 1).items[1].y).toBe(1)
    expect(xs(b, 3)).toEqual([1, 0, 2])
    expect(arrayView(b, 3).items[1].y).toBe(0)
  })

  test('measured text shrinks to fit a narrow cell, and never grows', () => {
    expect(arrayTextScale(200, 96)).toBe(1)
    expect(arrayTextScale(100, 180)).toBe(0.5)
    expect(arrayTextScale(100, 0)).toBe(1)
  })

  test('a step past the row does nothing, and returns at once', () => {
    const b = block([
      { do: 'mark', a: 0, b: 2_000_000_000 },
      { do: 'shift', a: 0, b: 2_000_000_000 },
      { do: 'lift', a: 1 },
      { do: 'drop', a: 2_000_000_000 },
    ])
    const view = arrayView(b, 10)
    expect(view.items.every((it) => it.done)).toBe(true)
    expect(view.items[0].x).toBe(0)
    expect(view.items[1].x).toBe(1)
  })

  test('the schema refuses slots past the most a row can hold', () => {
    expect(ArrayStepsSchema.safeParse([{ do: 'mark', a: 0, b: 20 }]).success).toBe(false)
  })

  test('a move into a taken slot is ignored, so no item gets lost', () => {
    const b = block([
      { do: 'shift', a: 0, b: 1 },
      { do: 'lift', a: 2 },
      { do: 'drop', a: 0 },
    ])
    expect(xs(b, 3)).toEqual([0, 1, 2])
  })

  test('swap and shift need both slots; compare may use one', () => {
    expect(ArrayStepsSchema.safeParse([{ do: 'swap', a: 0 }]).success).toBe(false)
    expect(ArrayStepsSchema.safeParse([{ do: 'shift', a: 0 }]).success).toBe(false)
    expect(ArrayStepsSchema.safeParse([{ do: 'compare', a: 0 }]).success).toBe(true)
  })

  test('counts comparisons, and keeps the latest note', () => {
    const b = block([
      { do: 'compare', a: 0, b: 1, note: 'first' },
      { do: 'compare', a: 1, b: 2 },
      { do: 'mark', a: 0, b: 2, note: 'last' },
    ])
    expect(arrayView(b, 1.5)).toMatchObject({ compares: 2, note: 'first' })
    expect(arrayView(b, 3)).toMatchObject({ compares: 2, note: 'last' })
    expect(arrayView(b, 3).items.every((it) => it.done)).toBe(true)
  })
})

describe('stack block', () => {
  test('has its own class, so scene layout keeps the stack class to itself', () => {
    const p = project([
      {
        id: 's',
        kind: 'blocks',
        minSeconds: 1,
        caption: '',
        blocks: [{ type: 'stack', steps: [{ do: 'push', name: 'main' }] }],
      },
    ])
    const { host } = mount(p)
    const scene = [...host.querySelectorAll('*')].find((e) => e.shadowRoot)?.shadowRoot
    const root = scene ?? host
    expect(root.querySelector('.stk')?.closest('.stack')).not.toBeNull()
  })

  const block = {
    type: 'stack',
    steps: [
      { do: 'push', name: 'main', vars: { n: 21 }, seconds: 1, frame: 0 },
      { do: 'push', name: 'twice', vars: { x: 21 }, seconds: 1, frame: 0, note: 'a copy' },
      { do: 'set', name: 'x', value: 42, seconds: 1, frame: 0 },
      { do: 'set', name: 'n', value: 1, seconds: 1, frame: 1 },
      { do: 'pop', seconds: 1, frame: 0 },
    ],
  } as never

  test('set needs a name and a value; push needs a name', () => {
    expect(StackStepsSchema.safeParse([{ do: 'set', name: 'n' }]).success).toBe(false)
    expect(StackStepsSchema.safeParse([{ do: 'set', value: 1 }]).success).toBe(false)
    expect(StackStepsSchema.safeParse([{ do: 'push' }]).success).toBe(false)
    expect(StackStepsSchema.safeParse([{ do: 'pop' }]).success).toBe(true)
  })

  test('frames pile up, newest last', () => {
    expect(stackView(block, 2).frames.map((f) => f.name)).toEqual(['main', 'twice'])
    expect(stackView(block, 2).note).toBe('a copy')
  })

  test('set changes the frame it names, counted from the top', () => {
    const { frames } = stackView(block, 4)
    expect(frames[1].vars.x).toBe(42)
    expect(frames[0].vars.n).toBe(1)
  })

  test('pop removes the top frame, and any time can be drawn first', () => {
    expect(stackView(block, 5).frames.map((f) => f.name)).toEqual(['main'])
    expect(stackView(block, 0.5).frames.map((f) => f.name)).toEqual(['main'])
  })
})

describe('a block that reveals its own contents is not revealed twice', () => {
  const withCards = project([
    {
      id: 'c',
      kind: 'blocks',
      minSeconds: 5,
      caption: '',
      blocks: [
        { type: 'headline', text: 'Beside it' },
        { type: 'cards', items: [{ title: 'One' }, { title: 'Two' }] },
      ],
    },
  ])

  test('the wrapper is left alone, so the first item fades once and lifts once', () => {
    // Opacity multiplies down the tree and transforms add. Revealed by the
    // player and by itself with the same `since`, the first card faded as
    // eased² and lifted 2.4u while the headline beside it lifted 1.2u.
    const { host, player } = mount(withCards)
    player.frame(0.15)
    const root = host.querySelector<HTMLElement>('[data-scene="c"]')!.shadowRoot!
    const wrappers = [...root.querySelectorAll<HTMLElement>('.block')]
    const cards = wrappers.find((w) => w.querySelector('.card'))!
    const headline = wrappers.find((w) => !w.querySelector('.card'))!

    // Mid-reveal the plain block is part-way through, on cubic-out and no other
    // curve: REVEAL is 0.4, so at t=0.15 the fraction is 0.375 and the opacity
    // is 1 - (1 - 0.375)^3, rounded to three places. Pinned because the shared
    // easing module's one condition is that reveal keeps this curve — without
    // the number here, swapping it for a gentler one passes every test.
    expect(headline.style.opacity).toBe('0.756')
    // Mid-reveal the plain block is part-way through; the cards wrapper is untouched.
    expect(Number(headline.style.opacity)).toBeGreaterThan(0)
    expect(Number(headline.style.opacity)).toBeLessThan(1)
    expect(cards.style.opacity, 'the cards wrapper must not be revealed').toBe('')
    expect(cards.style.transform, 'nor lifted').toBe('')

    // The cards still reveal themselves: the block is animated, not static.
    const first = cards.querySelector<HTMLElement>('.card')!
    expect(Number(first.style.opacity)).toBeGreaterThan(0)
    expect(Number(first.style.opacity)).toBeLessThan(1)
  })
})

describe('blocks keep moving after they have arrived', () => {
  const still = project([
    {
      id: 'q',
      kind: 'blocks',
      minSeconds: 8,
      caption: '',
      blocks: [
        { type: 'eyebrow', text: 'Chapter one' },
        { type: 'headline', text: 'One schema.' },
        { type: 'text', text: 'Two readers.' },
        { type: 'cards', items: [{ title: 'One' }, { title: 'Two' }] },
      ],
    },
  ])
  const shot = (host: HTMLElement) =>
    host.querySelector<HTMLElement>('[data-scene="q"]')!.shadowRoot!.innerHTML

  test('a frame seconds after the reveal is not the frame before it', () => {
    // The complaint this answers: eight block types had nothing but their entry
    // fade, so a lesson scene emitted a byte-identical picture for seconds at a
    // time and read as slides.
    const { host, player } = mount(still)
    player.frame(3)
    const a = shot(host)
    player.frame(5.5)
    expect(shot(host), 'the scene is frozen between 3 s and 5.5 s').not.toBe(a)
  })

  test('and the motion is still a pure function of the time', () => {
    // Segmented rendering draws frame ranges in parallel, so a frame must not
    // depend on which frame was drawn before it.
    const { host, player } = mount(still)
    player.frame(5.5)
    const first = shot(host)
    player.frame(1)
    player.frame(9)
    player.frame(5.5)
    expect(shot(host)).toBe(first)
  })

  test('a card lands with weight: it passes its place and comes back', () => {
    const { host, player } = mount(still)
    // `back` overshoots, so mid-entry the lift is negative — past where the card
    // comes to rest — which cubic-out never is.
    const lifts = [0.2, 0.25, 0.3, 0.35].map((t) => {
      player.frame(t)
      const card = host
        .querySelector<HTMLElement>('[data-scene="q"]')!
        .shadowRoot!.querySelector<HTMLElement>('.card')!
      return Number(/translateY\(calc\((-?[\d.]+)/.exec(card.style.transform)?.[1] ?? NaN)
    })
    expect(
      lifts.some((y) => y < 0),
      `lifts were ${lifts.join(', ')}`,
    ).toBe(true)
  })
})

describe('a tree draws itself in', () => {
  const tree = project([
    {
      id: 'tr',
      kind: 'blocks',
      minSeconds: 6,
      caption: '',
      blocks: [{ type: 'tree', lines: ['src/', '└ index.ts'] }],
    },
  ])

  test('each row wipes from the left, then is left alone', () => {
    const { host, player } = mount(tree)
    const rows = () => [
      ...host
        .querySelector<HTMLElement>('[data-scene="tr"]')!
        .shadowRoot!.querySelectorAll<HTMLElement>('.tree > div'),
    ]
    player.frame(0.2)
    const [first, second] = rows()
    // The first row is part-drawn; the second has not started, since it waits
    // half a second behind.
    expect(first!.style.clipPath).toMatch(/^inset\(0 [\d.]+% 0 0\)$/)
    expect(second!.style.clipPath).toBe('inset(0 100% 0 0)')
    // Once drawn, the clip is removed rather than left at 0 %, so nothing is
    // clipping the row for the rest of the scene.
    player.frame(3)
    expect(rows().map((r) => r.style.clipPath)).toEqual(['', ''])
  })
})

describe('a block can leave, not just arrive', () => {
  const leaving = (out?: number) =>
    project([
      {
        id: 'o',
        kind: 'blocks',
        minSeconds: 8,
        caption: '',
        blocks: [{ type: 'text', text: 'Gone by the end.', ...(out != null ? { out } : {}) }],
      },
    ])
  const wrap = (host: HTMLElement) =>
    host
      .querySelector<HTMLElement>('[data-scene="o"]')!
      .shadowRoot!.querySelector<HTMLElement>('.block')!

  test('it fades and drops from its own out time', () => {
    const { host, player } = mount(leaving(3))
    player.frame(2.9)
    expect(wrap(host).style.opacity, 'nothing before out').toBe('1')

    player.frame(3.2)
    const half = wrap(host)
    expect(Number(half.style.opacity)).toBeGreaterThan(0)
    expect(Number(half.style.opacity)).toBeLessThan(1)
    // Dropping away, which is the mirror of the lift it arrived on.
    expect(half.style.transform).toMatch(/translateY\(calc\(0\.[\d]+ \* 1\.2/)

    player.frame(4)
    expect(wrap(host).style.opacity, 'gone once the exit is done').toBe('0')
  })

  test('without out, nothing leaves', () => {
    const { host, player } = mount(leaving())
    player.frame(7.5)
    expect(wrap(host).style.opacity).toBe('1')
  })

  test('out does not lengthen the scene', () => {
    // The issue's constraint: sceneNeeds covers what a block needs to arrive.
    // An exit is the author saying it should be gone by then, not that the
    // scene owes it more time — otherwise every scene silently grows.
    const [withOut] = leaving(30).scenes
    const [without] = leaving().scenes
    expect(sceneNeeds(withOut!)).toBe(sceneNeeds(without!))
  })
})

describe('the code view scrolls rather than tears', () => {
  const source = Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n')
  const scrollAt = (t: number) => editorView(source, 4, 6, t).scroll

  test('no frame of a scroll jumps far enough to read as a tear', () => {
    // The complaint: at 30 fps a three-row jump moved about 15 px a frame, so
    // consecutive frames shared almost no text. Measured as rows moved between
    // consecutive frames, the worst frame was 0.316 and is now 0.131. The bar
    // sits between the two, so putting back either the old 0.22 s window (0.225)
    // or the old cubic-out curve (0.223) fails this on its own.
    let peak = 0
    let prev = scrollAt(0)
    for (let f = 1; f <= 30 * 20; f++) {
      const now = scrollAt(f / 30)
      peak = Math.max(peak, Math.abs(now - prev))
      prev = now
    }
    expect(peak, `worst frame moved ${peak.toFixed(4)} rows`).toBeLessThan(0.2)
  })

  test('and still arrives: slower is not the same as not moving', () => {
    const end = editorView(source, 4, 6, 100)
    expect(end.scroll).toBe(end.lines - 4)
    expect(scrollAt(20)).toBeGreaterThan(0)
  })
})

describe('a transition longer than the scenes it sits between', () => {
  // The first scene is a second long — a headline needs only its reveal, so
  // minSeconds decides it. The second asks for a five-second fade, longer than
  // that scene can give.
  const long = project([
    {
      id: 'p',
      kind: 'blocks',
      minSeconds: 1,
      caption: '',
      blocks: [{ type: 'headline', text: 'Before' }],
    },
    {
      id: 'n',
      kind: 'blocks',
      minSeconds: 4,
      caption: '',
      transition: 'fade',
      transitionSeconds: 5,
      blocks: [{ type: 'text', text: 'After' }],
    },
  ])
  const under = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-scene="p"]')!

  test('is cut to what the shorter of them can give', () => {
    const { host, player, timeline } = mount(long)
    const start = timeline.scenes[1]!.start
    // However long the engine made that scene, the five seconds asked for are
    // longer, which is the case this is about.
    const leaving = timeline.scenes[0]!.length
    expect(leaving).toBeLessThan(5)

    // Still crossing, a third of the way through it.
    player.frame(start + leaving * 0.3)
    expect(under(host).style.visibility).toBe('visible')

    // And done once that scene's own length is up, rather than running five
    // seconds and drawing it past its end — where a looping GIF or the blinking
    // caret lands on a phase it has nowhere else.
    player.frame(start + leaving * 1.05)
    expect(under(host).style.visibility).toBe('hidden')
  })

  test('a transition that fits is left alone', () => {
    const [, second] = long.scenes
    const fits = project([long.scenes[0]!, { ...second!, transitionSeconds: 0.5 }])
    const { host, player, timeline } = mount(fits)
    const start = timeline.scenes[1]!.start
    player.frame(start + 0.3)
    expect(under(host).style.visibility, 'still crossing at 0.3 of 0.5').toBe('visible')
    player.frame(start + 0.6)
    expect(under(host).style.visibility, 'and done at 0.6').toBe('hidden')
  })
})

describe('a Look can carry a mask and a filter', () => {
  // Only `filter` is asserted here, because only `filter` has a user yet: the
  // flip is lit with one. `mask` is applied by the same two lines, and the first
  // feathered wipe is what will hold it down.
  test('a filter reaches the element', () => {
    // The fields are only worth having if place() writes them, and place()
    // builds the whole style string at once — easy to add a field to the type
    // and forget the line that applies it.
    const flipped = project([
      {
        id: 'one',
        kind: 'blocks',
        minSeconds: 2,
        caption: '',
        blocks: [{ type: 'text', text: 'A' }],
      },
      {
        id: 'two',
        kind: 'blocks',
        minSeconds: 2,
        caption: '',
        transition: 'flip',
        blocks: [{ type: 'text', text: 'B' }],
      },
    ])
    const { host, player, timeline } = mount(flipped)
    player.frame(timeline.scenes[1]!.start + 0.1)
    const style = host.querySelector<HTMLElement>('[data-scene="one"]')!.getAttribute('style')!
    expect(style).toMatch(/filter: brightness\(/)
  })
})

describe('the hold at each end is a held frame', () => {
  test('a scene is never handed a time outside its own length', () => {
    // No built-in block can show this: every one of them clamps the time it is
    // given before using it. A custom scene is handed the number raw, which is
    // what makes the contract observable — and a project's own code is exactly
    // what must not be handed a negative time or one past the end.
    const reporting = parseProject({
      ...starterProject('H'),
      leadSeconds: 1,
      tailSeconds: 1,
      scenes: [
        {
          id: 'c',
          kind: 'custom',
          caption: '',
          minSeconds: 2,
          html: '<p id="n"></p>',
          script:
            'export function draw(t, ctx) { ctx.root.getElementById("n").textContent = String(Math.round(t * 100) / 100) }',
        },
      ],
    })
    const { host, player, timeline } = mount(reporting)
    const shown = () =>
      Number(
        host.querySelector<HTMLElement>('[data-scene="c"]')!.shadowRoot!.getElementById('n')!
          .textContent,
      )

    player.frame(0.5)
    expect(shown(), 'inside the lead').toBe(0)
    player.frame(timeline.total - 0.2)
    expect(shown(), 'inside the tail').toBe(timeline.scenes[0]!.length)
  })

  const held = parseProject({
    ...starterProject('H'),
    leadSeconds: 1,
    tailSeconds: 1,
    scenes: [
      {
        id: 'h',
        kind: 'blocks',
        minSeconds: 3,
        caption: '',
        blocks: [{ type: 'code', cps: 10, lang: 'ts', source: 'const a = 1' }],
      },
    ],
  })

  test('nothing has started during the lead, and nothing moves during the tail', () => {
    const { host, player, timeline } = mount(held)
    const typed = () =>
      host.querySelector<HTMLElement>('[data-scene="h"]')!.shadowRoot!.querySelector('.typed')!
        .textContent!

    // Half a second in, still inside the hold: the scene is on its first frame,
    // not drawn at a negative time.
    player.frame(0.5)
    expect(typed()).toHaveLength(0)

    // And after everything is done it holds the last frame rather than running
    // the scene past its own end.
    player.frame(timeline.total - 0.1)
    const last = typed()
    player.frame(timeline.total - 0.5)
    expect(typed(), 'the tail is one still frame').toBe(last)
  })
})

describe('a block whose exit is written before its entry', () => {
  test('it is no exit at all, rather than the block showing early', () => {
    // `exit` writes the wrapper after `reveal`, so an `out` before `at` undid the
    // entry: the block appeared, at the opacity its exit had reached, before it
    // was ever meant to be seen.
    const { host, player } = mount(
      project([
        {
          id: 'e',
          kind: 'blocks',
          minSeconds: 6,
          caption: '',
          blocks: [{ type: 'text', text: 'Late', at: 3, out: 1 }],
        },
      ]),
    )
    player.frame(1.1)
    const root = host.querySelector<HTMLElement>('[data-scene="e"]')!.shadowRoot!
    const wrap = root.querySelector<HTMLElement>('.block')!
    expect(Number(wrap.style.opacity)).toBe(0)
    // And it still arrives when it said it would.
    player.frame(3.4)
    expect(Number(wrap.style.opacity)).toBeGreaterThan(0.5)
  })
})

describe('a block that fills the frame', () => {
  const sceneWith = (...blocks: unknown[]) => [
    { id: 'b', kind: 'blocks', caption: '', spoken: '', blocks },
  ]

  test('it is mounted outside the stack that gets zoomed down', () => {
    const { host, player } = mount(
      project(
        sceneWith(
          { type: 'stage3d', actors: [], timeline: [] },
          { type: 'headline', text: 'Over the top of it' },
        ),
      ),
    )
    player.frame(0)
    const root = host.querySelector<HTMLElement>('[data-scene="b"]')!.shadowRoot!
    const canvas = root.querySelector('canvas')!
    const stack = root.querySelector<HTMLElement>('.stack')!

    // The stack is what a scene with more than fits is zoomed down by, and a
    // canvas meant to fill the frame cannot be zoomed with it: scaled down it
    // leaves a gap at the right and bottom, exactly when a sibling overflows.
    expect(stack.contains(canvas)).toBe(false)
    expect(root.querySelector<HTMLElement>('.scene')!.contains(canvas)).toBe(true)
    // The ordinary block still goes in the stack, which is what lays it out.
    expect(stack.textContent).toContain('Over the top of it')
  })

  test('its exit fades it without transforming its wrapper', () => {
    // A transform on the wrapper makes the wrapper the canvas's containing
    // block, and the wrapper has no height of its own: the 3D picture would
    // collapse to nothing on the exit's first frame instead of fading with it.
    const { host, player } = mount(
      project(sceneWith({ type: 'stage3d', actors: [], timeline: [], out: 1 })),
    )
    player.frame(1.2)
    const root = host.querySelector<HTMLElement>('[data-scene="b"]')!.shadowRoot!
    const wrap = root.querySelector<HTMLElement>('.scene > .block')!
    expect(Number(wrap.style.opacity)).toBeLessThan(1)
    expect(wrap.style.transform).toBe('')
  })

  test('a frame before the exit is drawn without it, whatever was drawn last', () => {
    // Nothing rewrites these wrappers each frame — reveal is skipped for a block
    // that fills the frame — so without a reset the exit's opacity stayed on.
    // The renderer draws the last frame first to fit the scene, so an earlier
    // frame after a later one is the ordinary path.
    const { host, player } = mount(
      project(sceneWith({ type: 'stage3d', actors: [], timeline: [], out: 1 })),
    )
    player.frame(3)
    player.frame(0.5)
    const root = host.querySelector<HTMLElement>('[data-scene="b"]')!.shadowRoot!
    const wrap = root.querySelector<HTMLElement>('.scene > .block')!
    expect(wrap.style.opacity === '' || Number(wrap.style.opacity) === 1).toBe(true)
  })

  test('an ordinary block is still in the stack', () => {
    const { host, player } = mount(project(sceneWith({ type: 'headline', text: 'Hello' })))
    player.frame(0)
    const root = host.querySelector<HTMLElement>('[data-scene="b"]')!.shadowRoot!
    expect(root.querySelector<HTMLElement>('.stack')!.childElementCount).toBe(1)
  })
})
