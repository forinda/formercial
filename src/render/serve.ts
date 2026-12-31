// The server a headless render needs, and nothing else: the page, the player
// bundle, and the project's own files.
//
// It replaces spawning `kick dev` on a free port, which booted Inertia, React,
// SQLite, the editor and every unrelated module so that a driver had a page to
// open. Four routes of node:http instead.
import { createServer, type Server } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { formatToken } from '@/core/render/render-project'
import { renderPage, type RenderPageData } from './html'

/**
 * The files a project may serve to its own page, by extension.
 *
 * An allowlist, so the folder is not a file server: `project.json` sits in it
 * and the page is handed the project already, and a key or a note someone
 * keeps beside their project is nobody's business either. `.map` is here for
 * the page script's source map, which the browser asks for by name.
 */
const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.map': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.hdr': 'image/vnd.radiance',
  '.exr': 'image/x-exr',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.webm': 'video/webm',
}

const typeOf = (path: string) => TYPES[path.slice(path.lastIndexOf('.')).toLowerCase()]

/**
 * A path inside `root`, or nothing.
 *
 * The page asks for files by name, and a render reads a project that may have
 * come from someone else: `../../.ssh/id_rsa` has to be a 404 and not a file.
 * Resolved and compared, rather than checked for `..`, so an encoded or
 * doubled-up form cannot spell its way out either.
 */
export function inside(root: string, path: string): string | undefined {
  const full = resolve(root, path)
  const rel = relative(resolve(root), full)
  if (rel === '' || rel.startsWith('..') || rel.startsWith(`..${sep}`)) return undefined
  return typeOf(full) ? full : undefined
}

export interface PageSource {
  /** The data the page draws, for the format asked for in the URL. */
  data(format: string): RenderPageData | undefined
  /** The built page script, as a file on disk. */
  script: string
  /** The folder the project's own files are read from. */
  files: string
}

/**
 * Serve one project's render page on a port of the OS's choosing.
 *
 * The same URL shape the app has, so `renderUrl` and every driver stay as they
 * are: /p/:slug/render/:format, /render/player.js, /p/:slug/file?path=…
 */
export async function servePage(
  slug: string,
  source: PageSource,
): Promise<{ origin: string; stop(): Promise<void> }> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const send = (code: number, type: string, body: string) =>
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }).end(body)
    if (url.pathname === `/render/player.js`) return file(source.script, res)
    const page = url.pathname.match(/^\/p\/([^/]+)\/render\/([^/]+)$/)
    if (page) {
      if (page[1] !== slug) return send(404, 'text/plain', 'no such project')
      const data = source.data(page[2].replace('x', ':'))
      if (!data) return send(404, 'text/plain', 'no such format')
      return send(
        200,
        'text/html; charset=utf-8',
        renderPage({ data, script: '/render/player.js' }),
      )
    }
    if (url.pathname === `/p/${slug}/file`) {
      const path = url.searchParams.get('path')
      const full = path === null ? undefined : inside(source.files, path)
      if (!full) return send(404, 'text/plain', 'no such file')
      return file(full, res)
    }
    send(404, 'text/plain', 'not found')
  })
  await new Promise<void>((ok, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', ok)
  })
  const { port } = server.address() as { port: number }
  return {
    origin: `http://127.0.0.1:${port}`,
    stop: () => new Promise<void>((ok) => server.close(() => ok())),
  }
}

/** Stream a file, or 404 if it is not there. Streamed: a .glb can be large. */
async function file(path: string, res: import('node:http').ServerResponse) {
  const found = await stat(path).catch(() => undefined)
  if (!found?.isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('no such file')
    return
  }
  res.writeHead(200, {
    'content-type': typeOf(path) ?? 'application/octet-stream',
    'content-length': String(found.size),
    'cache-control': 'no-store',
  })
  createReadStream(path).pipe(res)
}

/** Where `pnpm build` puts the page script. */
export const PLAYER_BUNDLE = join('dist', 'render', 'player.js')

/** The render URL a driver opens, for a format. */
export const pageUrl = (origin: string, slug: string, format: string) =>
  `${origin}/p/${slug}/render/${formatToken(format as never)}`
