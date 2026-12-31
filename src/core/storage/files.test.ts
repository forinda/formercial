import { readFileSync } from 'node:fs'
import { memoryStorage, type Storage } from '@forinda/kickjs-storage'
import { describe, expect, expectTypeOf, test } from 'vitest'
import { starterProject } from '@/core/project/project'
import type { FileBody, FileListOptions, FileListPage, FileStat, Files } from './files'
import { createWorkspace } from './workspace'

/**
 * A workspace's whole storage need, in the fewest lines that can satisfy it, and
 * with no driver behind it. If this keeps a project, the headless renderer can
 * read and write one from a plain folder.
 */
function tinyFiles(): Files & { keys: () => string[] } {
  const held = new Map<string, Uint8Array>()
  const bytes = (body: FileBody) =>
    typeof body === 'string' ? new TextEncoder().encode(body) : body
  return {
    keys: () => [...held.keys()],
    async put(key, body) {
      held.set(key, bytes(body))
    },
    async putIfAbsent(key, body) {
      if (held.has(key)) return false
      held.set(key, bytes(body))
      return true
    },
    async get(key) {
      return held.get(key) ?? null
    },
    async stat(key): Promise<FileStat | null> {
      const found = held.get(key)
      return found ? { size: found.byteLength } : null
    },
    async delete(key) {
      held.delete(key)
    },
    async list(options?: FileListOptions): Promise<FileListPage> {
      const keys = [...held.keys()].filter((k) => k.startsWith(options?.prefix ?? ''))
      if (options?.delimiter !== '/') return { keys }
      return { prefixes: [...new Set(keys.map((k) => `${k.split('/')[0]}/`))] }
    },
  }
}

describe('the Files contract', () => {
  test('a driver is not required: a workspace keeps projects on anything that implements it', async () => {
    const files = tinyFiles()
    const ws = createWorkspace(files)
    const { version } = await ws.write('demo', starterProject('Demo'), null)

    const read = await ws.read('demo')
    expect(read.version).toBe(version)
    expect(read.project.name).toBe('Demo')
    expect(files.keys()).toEqual(['demo/project.json'])

    await ws.putFile('demo', 'media/note.txt', 'hello')
    expect(await ws.stat('demo', 'media/note.txt')).toEqual({ size: 5 })
    expect(await ws.list()).toEqual([expect.objectContaining({ slug: 'demo', name: 'Demo' })])

    await ws.deleteFile('demo', 'media/note.txt')
    expect(await ws.stat('demo', 'media/note.txt')).toBeNull()
  })

  test('putIfAbsent decides who created the project', async () => {
    const ws = createWorkspace(tinyFiles())
    await ws.write('demo', starterProject('First'), null)
    // Second creator loses, rather than overwriting the first.
    await expect(ws.write('demo', starterProject('Second'), null)).rejects.toThrow()
    expect((await ws.read('demo')).project.name).toBe('First')
  })

  test('a workspace carries no database: history is imported for its type only', () => {
    // The undo history is backed by SQLite. `createWorkspace` has always taken it
    // as optional, but a value import pulled better-sqlite3 in whether or not one
    // was asked for, which is what kept the headless renderer tied to a database.
    // The wiring lives in open.ts; this is here so it stays there.
    const source = readFileSync('src/core/storage/workspace.ts', 'utf8')
    expect(source).toMatch(/^import type \{[^}]*\} from '\.\/history'$/m)
    expect(source).not.toMatch(/^import \{[^}]*\} from '\.\/history'$/m)
  })

  test("kickjs-storage still satisfies the contract, so the app's driver needs no shim", () => {
    // Fails to compile if the vendor surface drifts from what is declared here.
    expectTypeOf<Storage>().toExtend<Files>()
    expectTypeOf(memoryStorage()).toExtend<Files>()
  })
})
