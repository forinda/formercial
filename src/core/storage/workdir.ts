// ffmpeg, edge-tts and Chromium need real files. A work folder holds copies of
// what a step reads; what it makes goes back through the workspace.
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import type { Workspace } from './workspace'

/**
 * A file to stage: a path to read from the project, or a path with the bytes to
 * write there instead.
 *
 * The second kind is for files the app makes rather than the project holds —
 * the default transition sounds, which are synthesised (#141). They are staged
 * the same way and checked by the same `inside`, so nothing about where ffmpeg
 * may read changes; they simply never touch the user's project folder.
 */
export type WorkFile = string | { path: string; bytes: Uint8Array }

export async function withWorkdir<T>(
  ws: Workspace,
  slug: string,
  paths: WorkFile[],
  fn: (dir: string) => Promise<{ result: T; outputs: string[] }>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'formercial-'))
  const inside = (path: string) => {
    const full = resolve(dir, path)
    if (!full.startsWith(dir + sep)) throw new Error(`"${path}" is outside the work folder`)
    return full
  }
  try {
    for (const file of paths) {
      const path = typeof file === 'string' ? file : file.path
      const full = inside(path)
      const bytes = typeof file === 'string' ? await ws.getFile(slug, path) : file.bytes
      if (!bytes) throw new Error(`${slug}/${path} is missing`)
      await mkdir(dirname(full), { recursive: true })
      await writeFile(full, bytes)
    }
    const { result, outputs } = await fn(dir)
    for (const out of outputs) await ws.putFile(slug, out, await readFile(inside(out)))
    return result
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
