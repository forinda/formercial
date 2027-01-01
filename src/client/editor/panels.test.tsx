// Rendered with react-dom/server, as the schema-form tests are: enough to prove
// what the panel says, without pulling in a DOM test library.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { parseProject, type Project } from '@/core/project/project'
import { ThemePanel } from './panels'

const project = (scenes: unknown[], rest: Record<string, unknown> = {}): Project =>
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
    scenes,
    ...rest,
  })

const scene = (id: string, voice: 'tts' | 'recording', caption = 'Hello there') => ({
  id,
  kind: 'blocks',
  caption,
  spoken: 'Hello',
  voice,
  blocks: [{ type: 'headline', text: 'x' }],
})

const render = (p: Project) =>
  renderToStaticMarkup(
    <ThemePanel slug="demo" project={p} onChange={() => {}} onFontsChanged={() => {}} />,
  )

describe('what the panel says about word captions over a recording', () => {
  const words = { captions: true, captionStyle: 'words' }

  test('it names the recorded scenes, because they get the worse captions', () => {
    const html = render(project([scene('intro', 'tts'), scene('demo', 'recording')], words))
    expect(html).toContain('no word times')
    expect(html).toContain('demo')
    // The author would otherwise find out by watching the render. The words do
    // light on a recording now, from an estimate, so what the warning has to
    // say is that they are estimated — not that they do not light at all.
    expect(html).toContain('estimate')
    expect(html).not.toContain('split by the clock')
  })

  test('it counts, so one scene does not read as several', () => {
    const one = render(project([scene('demo', 'recording')], words))
    expect(one).toContain('Scene demo is set to')
    const two = render(project([scene('a', 'recording'), scene('b', 'recording')], words))
    expect(two).toContain('Scenes a, b are set to')
  })

  test('nothing is said when there is nothing to say', () => {
    // Captions split by the clock for everything: no two behaviours, no warning.
    const lines = render(project([scene('demo', 'recording')], { captions: true }))
    expect(lines).not.toContain('no word times')
    // Word captions, but every scene is voiced by the generated voice.
    const all = render(project([scene('intro', 'tts')], words))
    expect(all).not.toContain('no word times')
    // Word captions asked for, but captions are off altogether. (captions
    // defaults to true, so this has to say so.)
    const off = render(
      project([scene('demo', 'recording')], { captions: false, captionStyle: 'words' }),
    )
    expect(off).not.toContain('no word times')
    // And a scene with no caption of its own draws none either way, so it has
    // nothing to fall back and nothing to warn about.
    const blank = render(project([scene('demo', 'recording', '  ')], words))
    expect(blank).not.toContain('no word times')
  })
})
