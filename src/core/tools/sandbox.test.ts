import { execFile } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { hasCommand } from '@/core/media/media'
import { canSandbox, sandboxArgs } from '@/core/tools/sandbox'

const CURL = '/usr/bin/curl'
const hasBwrap = (await canSandbox()) && (await hasCommand(CURL, ['--version']))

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

  /**
   * Run a program under the real sandbox arguments; its stdout, or the failure.
   *
   * Asynchronous on purpose. `execFileSync` blocks this process's event loop, so
   * the server above could never answer while a child ran: curl would hit its own
   * timeout whatever the sandbox allowed, and the network test below would pass
   * for free. Caught in review of #189 — and the teeth check that was supposed to
   * catch it failed on vitest's own test timeout instead, which looked like the
   * assertion working.
   */
  const inside = async (cmd: string, args: string[]) => {
    try {
      const { stdout } = await promisify(execFile)('bwrap', [...sandboxArgs(job), cmd, ...args], {
        encoding: 'utf8',
        timeout: 30_000,
      })
      return { ok: true, out: stdout }
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string }
      return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` || String(err) }
    }
  }

  test('the harness can reach the server, so a zero really means blocked', async () => {
    const before = hits
    expect((await fetch(url)).status).toBe(200)
    expect(hits).toBe(before + 1)

    // And the same curl the sandboxed tests use can reach it from outside the
    // sandbox. Without this, a curl that could never reach anything would read
    // as the sandbox doing its job.
    const { stdout } = await promisify(execFile)(CURL, ['-s', '-m', '5', url], {
      encoding: 'utf8',
    })
    expect(stdout).toContain('reached')
    expect(hits).toBe(before + 2)
  }, 60_000)

  test('a file outside the job folder cannot be read', async () => {
    const r = await inside('/bin/cat', [outside])
    expect(r.ok).toBe(false)
    expect(r.out).not.toContain('OUTSIDESECRET')
  }, 60_000)

  test('the network cannot be reached', async () => {
    // curl has to run inside the sandbox before its failure can mean anything:
    // a missing or unrunnable binary fails the same way a blocked network does,
    // and would read as isolation. Caught in review of #189.
    expect((await inside(CURL, ['--version'])).ok).toBe(true)

    const before = hits
    const r = await inside(CURL, ['-s', '-m', '5', url])
    expect(r.ok).toBe(false)
    expect(r.out).not.toContain('reached')
    expect(hits).toBe(before)
  }, 60_000)

  test('the job folder is readable and writable', async () => {
    const r = await inside('/bin/sh', ['-c', 'echo ok > w.txt && cat w.txt'])
    expect(r.ok).toBe(true)
    expect(r.out.trim()).toBe('ok')
  }, 60_000)
})
