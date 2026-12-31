import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { canSandbox, sandboxArgs } from '@/core/tools/sandbox'

const hasBwrap = await canSandbox()

/**
 * The sandbox, tested directly rather than through a document.
 *
 * `office-safety.test.ts` used to carry the whole weight of this: an untrusted
 * document, converted with the sandbox and without it. On LibreOffice 26.2 that
 * no longer shows anything, because 26.2 refuses the payloads itself — measured,
 * with no profile and no sandbox, a linked image, a Calc `WEBSERVICE` call, an
 * external workbook reference and a linked text section all fetched nothing. So
 * those tests now pass whatever the sandbox does.
 *
 * These ask the sandbox the questions directly instead, and they fail when it is
 * weakened: dropping `--unshare-all` fails the network one, and binding the job
 * folder's parent fails the filesystem one. Both checked.
 */
describe.runIf(hasBwrap)('the sandbox itself', () => {
  let root = ''
  let job = ''
  let outside = ''
  let url = ''
  let hits = 0
  let server: Server
  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'sandbox-'))
    job = join(root, 'job')
    outside = join(root, 'outside', 'secret.txt')
    mkdirSync(job)
    mkdirSync(join(root, 'outside'))
    writeFileSync(outside, 'OUTSIDESECRET-9')
    server = createServer((_q, res) => {
      hits++
      res.writeHead(200).end('reached')
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  })
  afterAll(() => new Promise((r) => server.close(r)))

  /** Run a program under the real sandbox arguments; returns stdout or the failure. */
  const inside = (cmd: string, args: string[]) => {
    try {
      return {
        ok: true,
        out: execFileSync('bwrap', [...sandboxArgs(job), cmd, ...args], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 30_000,
        }),
      }
    } catch (err) {
      return { ok: false, out: String((err as { stderr?: string }).stderr ?? err) }
    }
  }

  test('the harness can reach the server, so a zero really means blocked', async () => {
    const before = hits
    expect((await fetch(url)).status).toBe(200)
    expect(hits).toBe(before + 1)
  })

  test('a file outside the job folder cannot be read', () => {
    const r = inside('/bin/cat', [outside])
    expect(r.ok).toBe(false)
    expect(r.out).not.toContain('OUTSIDESECRET')
  })

  test('the network cannot be reached', () => {
    const before = hits
    const r = inside('/usr/bin/curl', ['-s', '-m', '5', url])
    expect(r.ok).toBe(false)
    expect(r.out).not.toContain('reached')
    expect(hits).toBe(before)
  })

  test('the job folder is readable and writable', () => {
    const r = inside('/bin/sh', ['-c', 'echo ok > w.txt && cat w.txt'])
    expect(r.ok).toBe(true)
    expect(r.out.trim()).toBe('ok')
  })
})
