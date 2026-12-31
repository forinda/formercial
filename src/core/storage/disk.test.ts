// @vitest-environment node
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
  readFileSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { diskStorage } from '@forinda/kickjs-storage/disk'
import type { FileListPage, Files } from './files'
import { diskFiles } from './disk'

const fresh = () => mkdtempSync(join(tmpdir(), 'formercial-disk-'))
const text = (bytes: Uint8Array | null) => (bytes ? new TextDecoder().decode(bytes) : null)

describe('a project folder as Files', () => {
  test('writes, reads, stats and deletes', async () => {
    const root = fresh()
    const files = diskFiles({ root })
    await files.put('demo/project.json', '{"name":"Demo"}')
    expect(text(await files.get('demo/project.json'))).toBe('{"name":"Demo"}')
    expect(await files.stat('demo/project.json')).toEqual({ size: 15 })
    // On disk where a person can see it, not in a database.
    expect(readFileSync(join(root, 'demo/project.json'), 'utf8')).toBe('{"name":"Demo"}')
    await files.delete('demo/project.json')
    expect(await files.get('demo/project.json')).toBeNull()
    expect(await files.stat('demo/project.json')).toBeNull()
  })

  test('a missing key is null, not an error', async () => {
    const files = diskFiles({ root: fresh() })
    expect(await files.get('nope/project.json')).toBeNull()
    expect(await files.stat('nope/project.json')).toBeNull()
    await files.delete('nope/project.json')
  })

  test('putIfAbsent has one winner', async () => {
    const files = diskFiles({ root: fresh() })
    const [a, b] = await Promise.all([
      files.putIfAbsent('demo/project.json', 'first'),
      files.putIfAbsent('demo/project.json', 'second'),
    ])
    expect([a, b].filter(Boolean)).toHaveLength(1)
    expect(['first', 'second']).toContain(text(await files.get('demo/project.json')))
  })

  test('nothing half-written is left behind, or listed', async () => {
    const root = fresh()
    const files = diskFiles({ root })
    await files.put('demo/project.json', 'x')
    expect((await files.list({ prefix: 'demo/' })).keys).toEqual(['demo/project.json'])
    expect(existsSync(join(root, 'demo'))).toBe(true)
  })

  test('a key that could climb out of the root is refused', async () => {
    const files = diskFiles({ root: fresh() })
    for (const key of ['../escape.json', 'demo/../../escape.json', '/etc/passwd', 'demo\\x.json'])
      await expect(files.get(key), key).rejects.toThrow(/invalid key/)
  })

  test('and so is a link out of it', async () => {
    // A project folder can come from someone else.
    const root = fresh()
    const elsewhere = fresh()
    writeFileSync(join(elsewhere, 'secret.json'), 'not yours')
    symlinkSync(elsewhere, join(root, 'demo'))
    const files = diskFiles({ root })
    expect(await files.get('demo/secret.json')).toBeNull()
    await expect(files.put('demo/new.json', 'x')).rejects.toThrow(/symbolic link/)
  })

  test('lists projects without reading what is in them', async () => {
    const root = fresh()
    const files = diskFiles({ root })
    for (const slug of ['beta', 'alpha'])
      await files.put(`${slug}/project.json`, `{"name":"${slug}"}`)
    await files.put('alpha/media/a.png', 'png')
    writeFileSync(join(root, 'loose.txt'), 'not a project')
    const page = await files.list({ delimiter: '/' })
    expect(page.prefixes).toEqual(['alpha/', 'beta/'])
    expect(page.keys).toEqual(['loose.txt'])
  })
})

describe('the same answers as the driver the app uses', () => {
  // The app keeps @forinda/kickjs-storage; the headless renderer cannot carry
  // its peer on the framework. The two have to behave the same, so both run
  // the same script here and the results are compared.
  const script = async (files: Files) => {
    const out: unknown[] = []
    out.push(await files.put('demo/project.json', '{"a":1}'))
    out.push(text(await files.get('demo/project.json')))
    out.push((await files.stat('demo/project.json'))?.size)
    out.push(await files.putIfAbsent('demo/project.json', 'no'))
    out.push(await files.putIfAbsent('demo/media/a.png', 'png'))
    out.push(text(await files.get('demo/media/a.png')))
    out.push(await files.get('demo/nope.png'))
    out.push(await files.stat('demo/nope.png'))
    const page = await files.list({ delimiter: '/' })
    out.push(page.prefixes)
    await files.delete('demo/media/a.png')
    out.push(await files.get('demo/media/a.png'))
    // The driver reports a page as `files` with their details; the contract
    // asks only for names, and a workspace reads the names. Compared as names.
    const deep = (await files.list({ prefix: 'demo/' })) as FileListPage & {
      files?: { key: string }[]
    }
    out.push(deep.keys ?? deep.files?.map((f) => f.key))
    for (const bad of ['../x.json', 'demo/../../x.json', ''])
      out.push(
        await files.get(bad).then(
          () => 'allowed',
          () => 'refused',
        ),
      )
    return out
  }

  test('for writes, reads, listing and refusals alike', async () => {
    const mine = await script(diskFiles({ root: fresh() }))
    const theirs = await script(diskStorage({ root: fresh() }) as unknown as Files)
    expect(mine).toEqual(theirs)
  })
})
