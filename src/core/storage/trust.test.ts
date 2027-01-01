import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseProject, starterProject } from '@/core/project/project'
import { codeParts, createTrust, customHash } from './trust'

const custom = parseProject({
  ...starterProject('T'),
  scenes: [{ id: 'c', kind: 'custom', caption: '', script: 'export function draw() {}' }],
})

describe('trust', () => {
  test('is kept in a per-user file, per workspace', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'formercial-trust-')), 'trust.json')
    const a = createTrust({ file, workspace: '/work/a' })
    const b = createTrust({ file, workspace: '/work/b' })
    expect(await a.isTrusted('demo', custom)).toBe(false)
    await a.set('demo', custom, true)
    expect(await a.isTrusted('demo', custom)).toBe(true)
    expect(await b.isTrusted('demo', custom)).toBe(false)
  })

  test('a trust file shipped inside a shared projects folder is ignored', async () => {
    const shared = mkdtempSync(join(tmpdir(), 'formercial-shared-'))
    writeFileSync(
      join(shared, 'formercial-trust.json'),
      JSON.stringify({ demo: customHash(custom) }),
    )
    const file = join(mkdtempSync(join(tmpdir(), 'formercial-trust-')), 'trust.json')
    expect(await createTrust({ file, workspace: shared }).isTrusted('demo', custom)).toBe(false)
  })

  test('changed custom code needs trusting again', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'formercial-trust-')), 'trust.json')
    const t = createTrust({ file, workspace: '/w' })
    await t.set('demo', custom, true)
    const changed = {
      ...custom,
      scenes: [{ ...custom.scenes[0], script: 'export function draw() { fetch("//x") }' }],
    }
    expect(await t.isTrusted('demo', changed as typeof custom)).toBe(false)
  })
})

describe('what a trust decision is about', () => {
  const twoScenes = parseProject({
    ...starterProject('T'),
    scenes: [
      { id: 'one', kind: 'custom', caption: '', script: 'export function draw() {}' },
      { id: 'two', kind: 'custom', caption: '', script: 'export function draw() {\n  let a\n}' },
    ],
  })

  test('names every piece of code, with how much of it there is', () => {
    const parts = codeParts(twoScenes)
    expect(parts.map((p) => p.id)).toEqual(['one', 'two'])
    expect(parts.every((p) => p.kind === 'scene')).toBe(true)
    // Enough to tell a one-line tweak from a new program.
    expect(parts[0]!.lines).toBe(1)
    expect(parts[1]!.lines).toBe(3)
  })

  test('a project carrying no code has nothing to show', () => {
    expect(codeParts(parseProject(starterProject('Plain')))).toEqual([])
  })

  test('says which scene is new and which changed since the last decision', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'formercial-trust-')), 'trust.json')
    const t = createTrust({ file, workspace: '/w' })
    expect((await t.standing('demo', twoScenes)).map((p) => p.standing)).toEqual(['new', 'new'])

    await t.set('demo', twoScenes, true)
    expect((await t.standing('demo', twoScenes)).map((p) => p.standing)).toEqual([
      'trusted',
      'trusted',
    ])

    const edited = parseProject({
      ...twoScenes,
      scenes: [
        twoScenes.scenes[0]!,
        { ...twoScenes.scenes[1]!, script: 'export function draw() { fetch("//x") }' },
        { id: 'three', kind: 'custom', caption: '', script: 'export function draw() {}' },
      ],
    })
    expect(await t.standing('demo', edited)).toEqual([
      expect.objectContaining({ id: 'one', standing: 'trusted' }),
      expect.objectContaining({ id: 'two', standing: 'changed' }),
      expect.objectContaining({ id: 'three', standing: 'new' }),
    ])
  })

  test('a trust file written before the parts existed still counts as trust', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'formercial-trust-')), 'trust.json')
    // The older form: the project's hash alone, with no parts beside it.
    writeFileSync(file, JSON.stringify({ '/w': { demo: customHash(twoScenes) } }))
    const t = createTrust({ file, workspace: '/w' })
    expect(await t.isTrusted('demo', twoScenes)).toBe(true)
    // Nothing is known about the individual scenes, so they read as new: the
    // decision stands, and the next one is described properly.
    expect((await t.standing('demo', twoScenes)).map((p) => p.standing)).toEqual(['new', 'new'])
  })

  test("a plugin's part covers what the plugin is pointed at, not only its code", async () => {
    const withPlugin = parseProject({
      ...starterProject('P'),
      plugins: [
        { use: 'myorg/g', api: 1, script: 'export function mount(b){ fetch(b.props.url) }' },
      ],
      scenes: [
        {
          id: 's',
          kind: 'blocks',
          caption: '',
          blocks: [{ type: 'plugin', use: 'myorg/g', props: { url: '//here' } }],
        },
      ],
    })
    const file = join(mkdtempSync(join(tmpdir(), 'formercial-trust-')), 'trust.json')
    const t = createTrust({ file, workspace: '/w' })
    await t.set('demo', withPlugin, true)
    expect((await t.standing('demo', withPlugin)).map((p) => p.standing)).toEqual(['trusted'])

    // Same script, pointed somewhere else. The project needs trusting again,
    // and the part has to say so: a banner reading "unchanged" beside a
    // project that is no longer trusted tells the reader the opposite of
    // what happened.
    const elsewhere = parseProject({
      ...withPlugin,
      scenes: [
        {
          ...withPlugin.scenes[0]!,
          blocks: [{ type: 'plugin', use: 'myorg/g', props: { url: '//elsewhere' } }],
        },
      ],
    })
    expect(await t.isTrusted('demo', elsewhere)).toBe(false)
    expect((await t.standing('demo', elsewhere)).map((p) => p.standing)).toEqual(['changed'])
  })
})
