import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  nameProblem,
  onNpm,
  placeholder,
  publishArgs,
  registryArgs,
  reserveNpm,
} from './reserve-npm'

// What `npm view <name> version --json` leaves behind in each case.
const free = () => ({
  status: 1,
  stdout: '',
  stderr: 'npm error code E404\nnpm error 404 Not Found',
})
const taken = () => ({ status: 0, stdout: '"1.2.3"\n', stderr: '' })
const unreachable = () => ({ status: 1, stdout: '', stderr: 'npm error code ENOTFOUND' })

/** A repository root with the two files the placeholder is built from. */
// null, not undefined: a default parameter would put the licence back.
function repo(name?: string, license: string | null = 'Apache-2.0') {
  const root = mkdtempSync(join(tmpdir(), 'reserve-test-'))
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ ...(name ? { name } : {}), ...(license ? { license } : {}) }),
  )
  writeFileSync(join(root, 'LICENSE'), 'Apache License 2.0\n')
  return root
}

describe('reserving a name on npm', () => {
  test('refuses anything that is not a package name', () => {
    expect(nameProblem('formercial')).toBeUndefined()
    expect(nameProblem('@forinda/formercial-headless')).toBeUndefined()
    for (const bad of [
      '',
      undefined,
      'Formercial',
      'for mercial',
      '@forinda',
      '@/x',
      '@forinda/',
      'a/b',
    ])
      expect(nameProblem(bad), `should refuse ${JSON.stringify(bad)}`).toBeTruthy()
  })

  test('pins the publish to npm, scope included', () => {
    expect(registryArgs('formercial')).toEqual(['--registry=https://registry.npmjs.org/'])
    expect(registryArgs('@forinda/x')).toEqual([
      '--registry=https://registry.npmjs.org/',
      '--@forinda:registry=https://registry.npmjs.org/',
    ])
  })

  test('the placeholder is 0.0.0 and says where releases come from', () => {
    const p = placeholder('formercial', 'Apache-2.0')
    expect(p.version).toBe('0.0.0')
    expect(p.description).toMatch(/forinda\/formercial/)
  })

  test("the placeholder carries the repository's licence, not one written here", async () => {
    const sent: Array<Record<string, unknown>> = []
    await reserveNpm({
      dryRun: true,
      root: repo('formercial'),
      log: () => {},
      ask: free,
      publish: (_args, cwd) =>
        sent.push(
          JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as Record<string, unknown>,
        ),
    })
    expect(sent[0]!.license).toBe('Apache-2.0')

    await expect(
      reserveNpm({
        dryRun: true,
        root: repo('formercial', null),
        log: () => {},
        ask: free,
        publish: () => {},
      }),
    ).rejects.toThrow(/no license/)
  })

  test('E404 is free, a version is taken, and anything unclear refuses', () => {
    expect(onNpm('formercial', free)).toBe(false)
    expect(onNpm('formercial', taken)).toBe(true)
    // The point of the finding this replaced: an unreachable registry used to
    // read as "free", which is the one wrong way to be wrong here.
    expect(() => onNpm('formercial', unreachable)).toThrow(/could not say whether/)
  })

  test('asks npm, not the registry, so a private scoped package is seen', () => {
    const asked: string[] = []
    onNpm('@forinda/private-thing', (name) => (asked.push(name), taken()))
    expect(asked).toEqual(['@forinda/private-thing'])
    // registryArgs goes with the question too, so the answer is npm's own.
    expect(registryArgs('@forinda/private-thing')).toContain(
      '--@forinda:registry=https://registry.npmjs.org/',
    )
  })

  test('publishes the name package.json carries, never over one that exists', async () => {
    const sent: string[][] = []
    const log: string[] = []
    await reserveNpm({
      dryRun: false,
      root: repo('formercial'),
      log: (m) => log.push(m),
      ask: free,
      publish: (args) => sent.push(args),
    })
    expect(sent).toEqual([publishArgs('formercial', false)])
    expect(log[0]).toMatch(/Reserved formercial@0\.0\.0/)

    await expect(
      reserveNpm({
        dryRun: false,
        root: repo('formercial'),
        log: () => {},
        ask: taken,
        publish: () => {},
      }),
    ).rejects.toThrow(/already on npm/)
  })

  test('says dry-run either way, so an inherited npm_config_dry_run cannot lie', () => {
    expect(publishArgs('formercial', false)).toContain('--dry-run=false')
    expect(publishArgs('formercial', true)).toContain('--dry-run')
  })

  test('a dry run says so, and npm is told to publish nothing', async () => {
    const sent: string[][] = []
    const log: string[] = []
    await reserveNpm({
      dryRun: true,
      root: repo('formercial'),
      log: (m) => log.push(m),
      ask: free,
      publish: (args) => sent.push(args),
    })
    expect(sent[0]).toContain('--dry-run')
    expect(log[0]).toMatch(/Nothing published/)
  })

  test('a package.json with no name, and no name given, is refused', async () => {
    await expect(
      reserveNpm({ dryRun: true, root: repo(), log: () => {}, ask: free, publish: () => {} }),
    ).rejects.toThrow(/no name/)
  })
})
