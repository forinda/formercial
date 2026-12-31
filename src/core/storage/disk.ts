// A project folder, read and written with node:fs and nothing else.
//
// `files.ts` names the contract so the headless renderer can supply its own,
// and this is it: the same `Files` the app gets from `@forinda/kickjs-storage`,
// without the framework that package peers on. A published renderer is then
// zod, three and node builtins — no native module to build on a clean machine.
//
// The app keeps the driver. This is not a better one: it is the small part of
// one that a render needs, with the same guards.
import { randomUUID } from 'node:crypto'
import {
  link,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import type { Dirent } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import type { FileBody, FileListOptions, FileListPage, FileStat, Files } from './files'
import { checkKey } from './keys'

/** Written to a temporary name and renamed, so a reader never sees half a file. */
const TEMP = /\.[0-9a-f-]{36}\.tmp$/

const missing = (err: unknown) =>
  ['ENOENT', 'ENOTDIR'].includes((err as { code?: string }).code ?? '')

const bytesOf = (body: FileBody) =>
  typeof body === 'string' ? new TextEncoder().encode(body) : body

export function diskFiles(options: { root: string }): Files {
  const root = resolve(options.root)

  /**
   * Whether a path's real location is still under the root.
   *
   * A project folder can hold a symbolic link, and a link resolves inside the
   * folder by name while the bytes come from anywhere on the disk. Checked on
   * the real path of the folder a file sits in, as the driver does.
   */
  const inside = async (dir: string) => {
    try {
      const [here, base] = await Promise.all([realpath(dir), realpath(root)])
      return here === base || here.startsWith(base + sep)
    } catch (err) {
      if (missing(err)) return false
      throw err
    }
  }

  /** The file a key names, if it is a file of ours and it is there. */
  const readable = async (key: string) => {
    const path = join(root, checkKey(key))
    try {
      if (!(await inside(dirname(path)))) return null
      const info = await lstat(path)
      return info.isFile() ? { path, size: info.size } : null
    } catch (err) {
      if (missing(err)) return null
      throw err
    }
  }

  /** Where a key's bytes go, with its folder made and checked. */
  const writable = async (key: string) => {
    const path = join(root, checkKey(key))
    await mkdir(dirname(path), { recursive: true })
    if (!(await inside(dirname(path))))
      throw new Error(`diskFiles: '${key}' leads outside the root through a symbolic link`)
    return path
  }

  /** Every key under a folder, in order, as deep as the caller asked for. */
  async function* walk(dir: string, base: string, deep: boolean): AsyncGenerator<string> {
    const entries = await readdir(dir, { withFileTypes: true }).catch((err: unknown) => {
      if (missing(err)) return [] as Dirent[]
      throw err
    })
    for (const entry of [...entries].sort((a, b) => (a.name < b.name ? -1 : +(a.name > b.name)))) {
      const key = base + entry.name
      if (entry.isDirectory()) {
        if (deep) yield* walk(join(dir, entry.name), `${key}/`, true)
        else yield `${key}/`
      } else if (entry.isFile() && !TEMP.test(key)) yield key
    }
  }

  return {
    async put(key, body) {
      const path = await writable(key)
      const temp = `${path}.${randomUUID()}.tmp`
      try {
        await writeFile(temp, bytesOf(body))
        await rename(temp, path)
      } catch (err) {
        await rm(temp, { force: true })
        throw err
      }
    },

    // link() is the atomic part: it fails rather than replace, so two writers
    // racing to create the same project have one winner.
    async putIfAbsent(key, body) {
      const path = await writable(key)
      const temp = `${path}.${randomUUID()}.tmp`
      try {
        await writeFile(temp, bytesOf(body))
        await link(temp, path)
        return true
      } catch (err) {
        if ((err as { code?: string }).code === 'EEXIST') return false
        throw err
      } finally {
        await rm(temp, { force: true })
      }
    },

    async get(key) {
      const found = await readable(key)
      return found ? new Uint8Array(await readFile(found.path)) : null
    },

    async stat(key): Promise<FileStat | null> {
      const found = await readable(key)
      return found ? { size: found.size } : null
    },

    async delete(key) {
      const path = join(root, checkKey(key))
      if (!(await inside(dirname(path)))) return
      await rm(path, { force: true })
    },

    /**
     * Keys under `prefix`, or with `delimiter: '/'` the folders directly under
     * it instead of what is in them — which is how a workspace lists projects
     * without reading every file of every one.
     *
     * ponytail: no cursor, one page. A projects folder is a folder someone
     * keeps by hand; paging it is a bucket's problem, not a disk's.
     */
    async list(opts: FileListOptions = {}): Promise<FileListPage> {
      const prefix = opts.prefix ?? ''
      const deep = opts.delimiter !== '/'
      const from = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/') + 1) : ''
      const keys: string[] = []
      const prefixes: string[] = []
      for await (const found of walk(join(root, from), from, deep)) {
        if (!found.startsWith(prefix)) continue
        if (found.endsWith('/')) prefixes.push(found)
        else keys.push(found)
        if (opts.limit && keys.length >= opts.limit) break
      }
      return { keys, ...(opts.delimiter === '/' ? { prefixes } : {}) }
    },
  }
}
