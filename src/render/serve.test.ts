// @vitest-environment node
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { parseProject, starterProject, type Format } from '@/core/project/project'
import { embed, renderPage, type RenderPageData } from './html'
import { inside, servePage } from './serve'

const project = parseProject(starterProject('Demo'))
const data = (format: Format = '16:9'): RenderPageData => ({
  slug: 'demo',
  project,
  clips: {},
  format,
  trusted: true,
  files: '/p/demo/file',
})

describe('the page a driver opens', () => {
  test('it is a host element, its data and one module — no framework', () => {
    const html = renderPage({ data: data(), script: '/render/player.js' })
    expect(html).toContain('<div id="stage"></div>')
    expect(html).toContain('<script type="module" src="/render/player.js">')
    expect(html).not.toMatch(/react|inertia/i)
  })

  test("a project's own text cannot close the data element", () => {
    // JSON inside a script element ends at the first `</script`, wherever it is,
    // including inside a string — and a caption is a project's own text.
    const sneaky = parseProject({
      ...starterProject('</script><script>globalThis.pwned=1</script>'),
    })
    const html = renderPage({ data: { ...data(), project: sneaky }, script: '/x.js' })
    expect(html).not.toContain('<script>globalThis.pwned')
    expect(html.match(/<script/g)).toHaveLength(2)
    // Still the project's name, once the escape is read back as JSON.
    const json = /id="formercial-data">([\s\S]*?)<\/script>/.exec(html)![1]!
    expect(JSON.parse(json).project.name).toBe('</script><script>globalThis.pwned=1</script>')
  })

  test('and the title is escaped where it sits in markup', () => {
    const named = parseProject({ ...starterProject('A & B <hr>') })
    const html = renderPage({ data: { ...data(), project: named }, script: '/x.js' })
    expect(html).toContain('<title>A &amp; B &lt;hr&gt; 16:9</title>')
  })

  test('line separators survive, since a caption can carry one', () => {
    expect(embed({ s: '\u2028\u2029' })).toBe('{"s":"\\u2028\\u2029"}')
  })
})

describe('what the project folder may serve', () => {
  const root = mkdtempSync(join(tmpdir(), 'formercial-serve-'))

  test('a file inside it, by a type the page can use', () => {
    expect(inside(root, 'media/a.png')).toBe(join(root, 'media/a.png'))
    expect(inside(root, 'voice/s1.mp3')).toBe(join(root, 'voice/s1.mp3'))
  })

  test('nothing above it, however it is spelled', () => {
    // A render reads a project that may have come from someone else.
    for (const path of [
      '../../.ssh/id_rsa',
      'media/../../secrets.json',
      '/etc/passwd',
      'media/../../../../../../etc/hosts',
    ])
      expect(inside(root, path), path).toBeUndefined()
  })

  test('nor through a link out of it, however the link is named', () => {
    // A project folder can come from someone else, and a link resolves inside
    // the folder by name while the bytes come from anywhere on the disk.
    const secret = join(mkdtempSync(join(tmpdir(), 'formercial-else-')), 'id_rsa.png')
    writeFileSync(secret, 'not yours')
    mkdirSync(join(root, 'media'), { recursive: true })
    symlinkSync(secret, join(root, 'media', 'logo.png'))
    expect(inside(root, 'media/logo.png')).toBeUndefined()
  })

  test('and nothing whose type the page has no use for', () => {
    // project.json is in the folder, and the page is handed the project already.
    expect(inside(root, 'id_rsa')).toBeUndefined()
    expect(inside(root, 'notes.md')).toBeUndefined()
  })
})

describe('serving one project', () => {
  let server: { origin: string; stop(): Promise<void> }
  const root = mkdtempSync(join(tmpdir(), 'formercial-page-'))
  const script = join(root, 'player.js')

  beforeAll(async () => {
    writeFileSync(script, 'export const hi = 1\n')
    mkdirSync(join(root, 'media'), { recursive: true })
    writeFileSync(join(root, 'media', 'a.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    writeFileSync(join(root, 'project.json'), '{}')
    server = await servePage('demo', {
      script,
      files: root,
      data: (format) => (format === '16:9' ? data() : undefined),
    })
  })
  afterAll(async () => await server.stop())

  test('the page, at the URL every driver already opens', async () => {
    const res = await fetch(`${server.origin}/p/demo/render/16x9`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('id="formercial-data"')
  })

  test('the page script, as a module', async () => {
    const res = await fetch(`${server.origin}/render/player.js`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('javascript')
    expect(await res.text()).toContain('export const hi')
  })

  test("the project's own files, and nothing outside them", async () => {
    const png = await fetch(`${server.origin}/p/demo/file?path=media%2Fa.png`)
    expect(png.status).toBe(200)
    expect(png.headers.get('content-type')).toBe('image/png')
    expect([...new Uint8Array(await png.arrayBuffer())]).toEqual([0x89, 0x50, 0x4e, 0x47])
    // The project file is in the folder; the page is handed the project itself.
    expect((await fetch(`${server.origin}/p/demo/file?path=project.json`)).status).toBe(404)
    expect((await fetch(`${server.origin}/p/demo/file?path=..%2F..%2Fetc%2Fpasswd`)).status).toBe(
      404,
    )
  })

  test("what a project's own code may reach, and what its files may", async () => {
    // Custom scenes are compiled with new Function and run with the page's
    // privileges: the browser's policy is what narrows a trusted mistake.
    const page = await fetch(`${server.origin}/p/demo/render/16x9`)
    expect(page.headers.get('content-security-policy')).toContain("connect-src 'self'")
    const js = await fetch(`${server.origin}/render/player.js`)
    expect(js.headers.get('content-security-policy')).toContain("connect-src 'self'")
    // A project's own files get an origin of their own and nothing to reach.
    const png = await fetch(`${server.origin}/p/demo/file?path=media%2Fa.png`)
    expect(png.headers.get('content-security-policy')).toContain('sandbox')
    expect(png.headers.get('x-content-type-options')).toBe('nosniff')
  })

  test('nothing from a page that reached it under another name', async () => {
    // The port is the OS's choice and the server lives as long as one render,
    // but a page can resolve a name of its own to 127.0.0.1 and read what
    // answers there.
    // node:http, not fetch: a browser's fetch refuses to set Host, and a page
    // that rebinds a name does not have to — the browser sends that name.
    const status = await new Promise<number>((ok) => {
      const req = request(
        {
          host: '127.0.0.1',
          port: Number(new URL(server.origin).port),
          path: '/p/demo/render/16x9',
          headers: { host: 'rebind.example.test' },
        },
        (res) => {
          res.resume()
          ok(res.statusCode ?? 0)
        },
      )
      req.end()
    })
    expect(status).toBe(403)
  })

  test('nothing for another project, another format, or another path', async () => {
    expect((await fetch(`${server.origin}/p/other/render/16x9`)).status).toBe(404)
    expect((await fetch(`${server.origin}/p/demo/render/9x16`)).status).toBe(404)
    expect((await fetch(`${server.origin}/api/v1/drivers`)).status).toBe(404)
  })
})
