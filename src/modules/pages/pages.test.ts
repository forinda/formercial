import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createTestApp } from '@forinda/kickjs-testing'
import { InertiaAdapter } from '@forinda/kickjs-inertia'
import { expressRuntime } from '@forinda/kickjs'
import { memoryStorage } from '@forinda/kickjs-storage'
import { STORAGE } from '@forinda/kickjs-storage/adapter'
import express from 'express'
import { createRegistry } from '@/core/render/registry'
import { ProjectsModule } from '@/modules/projects/projects.module'
import { REGISTRY } from '@/modules/projects/tokens'
import { PagesModule } from './pages.module'

// No client build or `kick dev` needed: without one, pages render without
// their scripts. `version` is pinned so an Inertia visit that sends it isn't
// answered 409 once the client has been built.
async function boot() {
  const { app } = await createTestApp({
    runtime: expressRuntime(),
    modules: [ProjectsModule(), PagesModule()],
    adapters: [InertiaAdapter({ version: 'test', errorPage: 'Error' })],
    middlewares: [express.json()],
    overrides: [
      [STORAGE, memoryStorage()],
      [REGISTRY, createRegistry({})],
    ],
  })
  const http = request(app.handle.bind(app))
  await http.post('/api/v1/projects').send({ name: 'Demo' }).expect(201)
  return http
}

const visit = { 'X-Inertia': 'true', 'X-Inertia-Version': 'test' }

describe('PagesController', () => {
  it('GET / renders Projects', async () => {
    const res = await (await boot()).get('/').set(visit).expect(200)
    expect(res.body.component).toBe('Projects')
    expect(res.body.props.projects).toMatchObject([{ slug: 'demo', name: 'Demo', scenes: 1 }])
    expect(res.body.props.presets.map((p: { id: string }) => p.id)).toEqual([
      'showcase',
      'doodle-light-bulb',
      'typescript-types',
      'javascript-const-let',
      'python-objects',
    ])
  })

  it('the signing workspace has its own page', async () => {
    const http = await boot()
    const res = await http.get('/utilities/sign').set(visit).expect(200)
    expect(res.body.component).toBe('SignWorkspace')
    expect(res.body.props.tool.id).toBe('pdf-workspace-sign')
    // Its tool id, and the old corner-signing tool's page, lead there too.
    for (const old of ['pdf-workspace-sign', 'pdf-sign'])
      expect((await http.get(`/utilities/${old}`).expect(302)).headers.location).toBe(
        '/utilities/sign',
      )
  })

  it('a stored signing document opens in the workspace', async () => {
    const http = await boot()
    const res = await http.get('/utilities/sign/0123456789abcdef').set(visit).expect(200)
    expect(res.body.component).toBe('SignWorkspace')
    expect(res.body.props.id).toBe('0123456789abcdef')
    for (const bad of ['..%2F_signatures', 'ABCDEF0123456789', 'x'])
      await http.get(`/utilities/sign/${bad}`).set(visit).expect(404)
  })

  it('GET /fun/<code> renders a room only for a real room code', async () => {
    const http = await boot()
    const res = await http.get('/fun/abc234').set(visit).expect(200)
    expect(res.body.component).toBe('FunRoom')
    expect(res.body.props.code).toBe('ABC234')
    // A code ends up in request paths on that page: anything else is a 404.
    for (const bad of ['..%2F..%2Fprojects%2Fdemo%2Ftrust', 'ABC23', 'ABCDEFG', 'IL0O1Q'])
      await http.get(`/fun/${bad}`).set(visit).expect(404)
  })

  it('GET /fun/play/<id> renders a solo game only for a safe id', async () => {
    const http = await boot()
    const res = await http.get('/fun/play/snake').set(visit).expect(200)
    expect(res.body.component).toBe('FunPlay')
    expect(res.body.props.id).toBe('snake')
    for (const bad of ['..%2F..%2Fprojects', 'Snake', 'a'.repeat(41)])
      await http.get(`/fun/play/${bad}`).set(visit).expect(404)
  })

  it('GET /p/demo renders Editor with the project', async () => {
    const res = await (await boot()).get('/p/demo').set(visit).expect(200)
    expect(res.body.component).toBe('Editor')
    expect(res.body.props).toMatchObject({ slug: 'demo', trusted: true, clips: {} })
    expect(res.body.props.project.name).toBe('Demo')
    expect(res.body.props.version).toMatch(/^[0-9a-f]{64}$/)
  })

  it('GET /p/demo/render/9x16 serves the render page itself, not an app page', async () => {
    // Plain HTML and not Inertia: the same page the headless renderer serves,
    // from the same builder, so the font gate in it cannot drift between them.
    const res = await (await boot()).get('/p/demo/render/9x16').set(visit).expect(200)
    expect(res.headers['content-type']).toContain('text/html')
    expect(res.text).toContain('id="formercial-data"')
    const data = JSON.parse(
      /id="formercial-data">([\s\S]*?)<\/script>/.exec(res.text)![1]!.replace(/\\u003c/g, '<'),
    )
    expect(data).toMatchObject({ slug: 'demo', format: '9:16', trusted: true })
    expect(data.project.name).toBe('Demo')
    // And it carries no React: the page is a host element, its data and a module.
    expect(res.text).not.toContain('inertia')
  })

  it('GET /p/nope is a 404 page', async () => {
    const res = await (await boot()).get('/p/nope').set(visit).expect(404)
    expect(res.body.component).toBe('Error')
  })

  it('GET /p/demo/render/4x3 is a 404 page', async () => {
    await (await boot()).get('/p/demo/render/4x3').set(visit).expect(404)
  })
})
