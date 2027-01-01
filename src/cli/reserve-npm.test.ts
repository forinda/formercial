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

const free = async () => ({ status: 404, ok: false }) as Response
const taken = async () => ({ status: 200, ok: true }) as Response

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
      get: free,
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
        get: free,
        publish: () => {},
      }),
    ).rejects.toThrow(/no license/)
  })

  test('404 is free, 200 is taken, anything else is an error', async () => {
    expect(await onNpm('formercial', free)).toBe(false)
    expect(await onNpm('formercial', taken)).toBe(true)
    await expect(
      onNpm(
        'formercial',
        async () => ({ status: 500, ok: false, statusText: 'Server Error' }) as Response,
      ),
    ).rejects.toThrow(/500 Server Error/)
  })

  test('publishes the name package.json carries, never over one that exists', async () => {
    const sent: string[][] = []
    const log: string[] = []
    await reserveNpm({
      dryRun: false,
      root: repo('formercial'),
      log: (m) => log.push(m),
      get: free,
      publish: (args) => sent.push(args),
    })
    expect(sent).toEqual([publishArgs('formercial', false)])
    expect(log[0]).toMatch(/Reserved formercial@0\.0\.0/)

    await expect(
      reserveNpm({
        dryRun: false,
        root: repo('formercial'),
        log: () => {},
        get: taken,
        publish: () => {},
      }),
    ).rejects.toThrow(/already on npm/)
  })

  test('a dry run says so, and npm is told to publish nothing', async () => {
    const sent: string[][] = []
    const log: string[] = []
    await reserveNpm({
      dryRun: true,
      root: repo('formercial'),
      log: (m) => log.push(m),
      get: free,
      publish: (args) => sent.push(args),
    })
    expect(sent[0]).toContain('--dry-run')
    expect(log[0]).toMatch(/Nothing published/)
  })

  test('a package.json with no name, and no name given, is refused', async () => {
    await expect(
      reserveNpm({ dryRun: true, root: repo(), log: () => {}, get: free, publish: () => {} }),
    ).rejects.toThrow(/no name/)
  })
})
