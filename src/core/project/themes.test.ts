import { describe, expect, test } from 'vitest'
import { parseProject, starterProject } from './project'
import { registerTheme, themes, withTheme } from './themes'

describe('named looks', () => {
  test('the built-in ones are there, each with a full palette', () => {
    const all = themes()
    expect(all.map((t) => t.id)).toContain('paper')
    for (const named of all) {
      expect(Object.keys(named.theme.colors)).toHaveLength(8)
      expect(named.theme.fonts.display).toBeTruthy()
    }
  })

  test('applying one writes its values in, and the project still parses', () => {
    const wearing = withTheme(starterProject('Look'), 'paper')
    expect(wearing.theme.colors.bg).toBe('#fbf8ef')
    // Copied in, not referenced: the project stays a complete description of
    // itself, and nothing about rendering has to know a theme exists.
    expect(parseProject(wearing).theme.colors.bg).toBe('#fbf8ef')
  })

  test("a project's own font files survive a change of palette", () => {
    const withFont = parseProject({
      ...starterProject('Fonts'),
      theme: {
        ...starterProject('Fonts').theme,
        fonts: {
          display: 'Unbounded',
          body: 'IBM Plex Sans',
          mono: 'JetBrains Mono',
          files: [{ family: 'Unbounded', weight: 700, path: 'media/fonts/unbounded.woff2' }],
        },
      },
    })
    expect(withTheme(withFont, 'midnight').theme.fonts.files).toHaveLength(1)
  })

  test('a theme nobody has is refused with the ones there are', () => {
    expect(() => withTheme(starterProject('X'), 'mauve')).toThrow(/no theme "mauve".*paper/s)
  })

  test('a registered theme needs a scope, like every other registered name', () => {
    const dusk = {
      id: 'dusk',
      title: 'Dusk',
      description: '',
      theme: starterProject('T').theme,
    }
    expect(() => registerTheme(dusk)).toThrow(/scope/)
    registerTheme({ ...dusk, id: 'myorg/dusk' })
    expect(themes().map((t) => t.id)).toContain('myorg/dusk')
    expect(() => registerTheme({ ...dusk, id: 'myorg/dusk' })).toThrow(/two themes/)
  })
})
