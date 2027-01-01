// GitHub Pages serves a folder's index.html at /guide/voice/ and redirects
// /guide/voice to it, so every link in the site took a 301 hop — the theme
// writes them without the trailing slash, and so does the README. Copying each
// page's index.html to <path>.html makes Pages serve /guide/voice straight off
// and redirect the slashed form to it instead.
//
// clarusjs has writeFlatPages for exactly this, but it is reached through the
// Netlify and Cloudflare adapters in @clarusjs/deploy and is not exported on
// its own, and a deploy package is a lot to install to copy HTML. The routes
// come from the build's own manifest rather than a walk of the output, so only
// real pages are copied.
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), '../site/dist')
const { routes } = JSON.parse(readFileSync(join(out, 'clarusjs-manifest.json'), 'utf8'))
let copied = 0

for (const [route, page] of Object.entries(routes)) {
  if (page.mode !== 'static' || !page.html?.endsWith('/index.html')) continue
  const flat = join(out, 'client', `${page.html.slice(0, -'/index.html'.length)}.html`)
  // 404.html is already written flat, and the root page has no path to flatten.
  if (route === '/' || existsSync(flat)) continue
  copyFileSync(join(out, 'client', page.html), flat)
  copied++
}

console.log(`docs: ${copied} page(s) also written flat, so Pages serves them without a redirect`)
