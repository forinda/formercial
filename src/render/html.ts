// The page a render driver opens, as a string.
//
// One builder for both ways it is served: the tiny server `kick formercial
// render` starts, and the app's own route. The font gate and the
// window.formercial contract live in the page script beside it, so the two
// cannot drift — which is the whole point of there being one page.
import type { Format, Project } from '@/core/project/project'
import type { Clip } from '@/core/project/timeline'

/** What the page needs to draw: the same four things the React page took as props. */
export interface RenderPageData {
  slug: string
  project: Project
  clips: Record<string, Clip>
  format: Format
  trusted: boolean
  /**
   * Where the project's own files are served from. The page appends
   * `?path=media/x.png`, so this is a path and not a template.
   */
  files: string
}

/** Where the page script finds its data. */
export const DATA_ID = 'formercial-data'

/**
 * JSON inside a script element ends at the first `</script`, wherever it is —
 * including inside a string, which a project's own text can contain. Escaping
 * the `<` keeps it valid JSON and impossible to close the element with.
 *
 * `\u2028` and `\u2029` are valid in JSON strings and not in JavaScript source,
 * which this is not parsed as — but the element's content is read by the page,
 * and a stray line separator in a caption should not depend on that distinction.
 */
export const embed = (data: unknown): string =>
  JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

/**
 * The whole document: a host element, the data, and the page script.
 *
 * No framework. The React page this replaces used a component for one ref and
 * one effect, and running it meant booting Inertia, React and the app behind it
 * to serve fifty lines.
 */
export function renderPage(opts: { data: RenderPageData; script: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeText(opts.data.project.name)} ${opts.data.format}</title>
<style>html,body{margin:0;padding:0;background:#000}#stage{width:100vw;height:100vh;overflow:hidden}</style>
</head>
<body>
<div id="stage"></div>
<script type="application/json" id="${DATA_ID}">${embed(opts.data)}</script>
<script type="module" src="${escapeText(opts.script)}"></script>
</body>
</html>
`
}

/** Text in an element or an attribute, where `<`, `&` and quotes have meaning. */
const escapeText = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
