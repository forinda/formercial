// Named looks a project can be started in, or switched to.
//
// A theme is eight colors and three font families, and every project carries
// its own copy — applying one writes those values into the project, so the
// project stays a complete description of itself and nothing about rendering
// has to know a theme exists. A plugin that brings blocks can bring the look
// they were drawn for; a person who just wants a different palette does not
// have to pick eight colors by hand.
import { checkApi, checkPluginId } from '@/core/plugin-id'
import { DEFAULT_THEME, type Theme } from './project'

export type NamedTheme = {
  /** Scoped, like every other registered id: `myorg/dusk`, not `dusk`. */
  id: string
  title: string
  /** One line on where it is meant to be read: a lesson, a dark stage, print. */
  description: string
  theme: Theme
}

const fonts = DEFAULT_THEME.fonts

/**
 * The looks that ship here: the default, and the three the built-in presets
 * are drawn in. Named so they can be chosen rather than copied out of a
 * preset's JSON, which is what anyone wanting one of them did before.
 */
const BUILT_IN: NamedTheme[] = [
  {
    id: 'deep-teal',
    title: 'Deep teal',
    description: 'The default: warm amber on a dark teal stage',
    theme: DEFAULT_THEME,
  },
  {
    id: 'midnight',
    title: 'Midnight',
    description: 'Blue on navy, for code that should read as screen, not paper',
    theme: {
      colors: {
        bg: '#0b1a2e',
        panel: '#10243f',
        line: '#24466e',
        fg: '#eef3fa',
        muted: '#94a9c4',
        accent: '#4f9cf0',
        good: '#6fd3a8',
        bad: '#f07178',
      },
      fonts,
    },
  },
  {
    id: 'paper',
    title: 'Paper',
    description: 'Ink on warm white, for lessons people watch in daylight',
    theme: {
      colors: {
        bg: '#fbf8ef',
        panel: '#fdfbf4',
        line: '#e3dcc9',
        fg: '#24303b',
        muted: '#5f6b74',
        accent: '#c97a00',
        good: '#2f7d53',
        bad: '#b3331f',
      },
      fonts,
    },
  },
  {
    id: 'slate',
    title: 'Slate',
    description: 'Amber on cool grey, quieter than the default',
    theme: {
      colors: {
        bg: '#14161c',
        panel: '#1c2029',
        line: '#2e3442',
        fg: '#f1f3f7',
        muted: '#9aa3b2',
        accent: '#f2c14e',
        good: '#7fd1b9',
        bad: '#e3735e',
      },
      fonts,
    },
  },
]

const BY_ID = new Map<string, NamedTheme>(BUILT_IN.map((t) => [t.id, t]))

/**
 * Add a look of your own.
 *
 * A theme that brings a font registers the face through `registerFontFace`,
 * the same path a project's own fonts take: an `@font-face` cannot live in a
 * shadow root, so the player hoists them all to the page. A theme injecting
 * its own stylesheet would work in the preview and quietly fall back to a
 * default font in the render.
 */
export function registerTheme(theme: NamedTheme & { api: number }) {
  checkPluginId('theme', theme.id)
  checkApi('theme', theme.id, theme.api)
  if (BY_ID.has(theme.id)) throw new Error(`two themes are named "${theme.id}"`)
  BY_ID.set(theme.id, theme)
}

/** Every look this build offers, built in or registered. */
export const themes = (): NamedTheme[] => [...BY_ID.values()]

/**
 * A project wearing a named look.
 *
 * The colors and families are copied in; the project's own font files are
 * kept, because they are its files and a palette has no business deleting
 * them.
 */
export function withTheme<P extends { theme: Theme }>(project: P, id: string): P {
  const named = BY_ID.get(id)
  if (!named) throw new Error(`no theme "${id}": choose ${[...BY_ID.keys()].join(', ')}`)
  return {
    ...project,
    theme: {
      colors: { ...named.theme.colors },
      fonts: {
        ...named.theme.fonts,
        ...(project.theme.fonts.files ? { files: project.theme.fonts.files } : {}),
      },
    },
  }
}
