import { errorHandler, expressRuntime } from '@forinda/kickjs'
import { MCP_ADAPTER, McpAdapter, type McpAdapterInstance } from '@forinda/kickjs-mcp'
import { memoryStorage } from '@forinda/kickjs-storage'
import { STORAGE } from '@forinda/kickjs-storage/adapter'
import { createTestApp } from '@forinda/kickjs-testing'
import express from 'express'
import request from 'supertest'
import { describe, expect, test, vi } from 'vitest'
import { starterProject } from '@/core/project/project'
import type { RenderDriver } from '@/core/render/driver'
import { createRegistry } from '@/core/render/registry'
import { localOnly } from '@/middleware/local-only'
import { withDomainErrors } from './http/domain-errors'
import { ProjectsModule } from './projects.module'
import { renderOrigin } from './http/render-origin'
import { REGISTRY } from './tokens'

const fake: RenderDriver = {
  name: 'chromium-ffmpeg-fake',
  check: async () => ({ ok: true, missing: [] }),
  render: async () => ({ mp4: 'renders/a.mp4', srt: 'renders/a.srt' }),
}

async function boot() {
  const { app, container } = await createTestApp({
    runtime: expressRuntime(),
    modules: [ProjectsModule()],
    middlewares: [localOnly(), express.json()],
    onError: withDomainErrors(errorHandler()),
    adapters: [McpAdapter({ name: 'formercial', mode: 'explicit' })],
    overrides: [
      [STORAGE, memoryStorage()],
      [REGISTRY, createRegistry({ drivers: [fake] })],
    ],
  })
  const mcp = container.resolve(MCP_ADAPTER) as McpAdapterInstance
  const http = request(app.handle.bind(app))
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const tool = mcp.getTools().find((t) => t.name === name)
    if (!tool) throw new Error(`no tool ${name}`)
    const result = await mcp.dispatchTool(tool, args)
    const text = (result.content[0] as { text: string }).text
    let json: any
    try {
      json = JSON.parse(text.replace(/^Accepted \(202\)[^\n]*\n/, ''))
    } catch {
      json = undefined
    }
    return { isError: !!result.isError, text, json }
  }
  return { mcp, http, call }
}

const custom = (script: string) => ({
  ...starterProject('Demo'),
  scenes: [{ id: 'c', kind: 'custom', caption: '', script }],
})

describe('mcp tools', () => {
  test('finds an icon and adds it to the project', async () => {
    const { call } = await boot()
    const { json: created } = await call('create_project', { name: 'Icons' })
    const slug = created.slug
    const real = globalThis.fetch
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      if (!String(url).startsWith('https://api.iconify.design')) return real(url, init)
      return Promise.resolve(
        new Response(
          String(url).includes('/search?')
            ? JSON.stringify({ icons: ['logos:postgresql'] })
            : '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        ),
      )
    })
    try {
      const found = await call('search_icons', { slug, query: 'postgres' })
      expect(found.json.icons).toEqual(['logos:postgresql'])
      const added = await call('add_icon', { slug, name: 'logos:postgresql' })
      expect(added.json.path).toBe('media/icons/logos-postgresql.svg')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('exposes exactly the agent tools: no trust, recordings, uploads or deletes', async () => {
    const { mcp } = await boot()
    expect(
      mcp
        .getTools()
        .map((t) => t.name)
        .sort(),
    ).toEqual([
      'actor_schema',
      'add_icon',
      'block_schema',
      'check_project',
      'create_project',
      'get_project',
      'get_renders',
      'list_actor_kinds',
      'list_block_types',
      'list_drivers',
      'list_history',
      'list_presets',
      'list_projects',
      'list_transitions',
      'preview_frame',
      'project_schema',
      'render_project',
      'resolve_timeline',
      'restore_revision',
      'search_icons',
      'update_project',
      'voice_project',
    ])
  })

  test('an agent can check a project before writing it, and is told what to write', async () => {
    const { call } = await boot()
    const good = await call('check_project', { project: starterProject('Fine') })
    expect(good.json).toMatchObject({ ok: true, problems: [] })

    const bad = await call('check_project', {
      project: {
        ...starterProject('Broken'),
        scenes: [{ id: 'one', kind: 'blocks', caption: 'x', transition: 'teleport', blocks: [] }],
      },
    })
    expect(bad.json.ok).toBe(false)
    expect(bad.json.problems[0].at).toContain('transition')
    // Nothing was stored: a check is not a write.
    const after = await call('list_projects')
    expect(after.json.find((p: { name: string }) => p.name === 'Broken')).toBeUndefined()
  })

  test('and is told when a 3D scene names an actor nobody placed', async () => {
    // The schema cannot catch this one: every field is the right shape.
    const { call } = await boot()
    const checked = await call('check_project', {
      project: {
        ...starterProject('Stage'),
        scenes: [
          {
            id: 'one',
            kind: 'blocks',
            caption: 'x',
            blocks: [
              {
                type: 'stage3d',
                actors: [{ kind: 'vector', id: 'v', from: 'ghost' }],
              },
            ],
          },
        ],
      },
    })
    expect(checked.json.ok).toBe(false)
    expect(JSON.stringify(checked.json.problems)).toContain('ghost')
  })

  test('an agent can ask how long the video is without rendering it', async () => {
    const { call } = await boot()
    const { json: created } = await call('create_project', { name: 'Length' })
    const timed = await call('resolve_timeline', { slug: created.slug })
    expect(timed.json.total).toBeGreaterThan(0)
    expect(timed.json.scenes[0]).toMatchObject({ start: expect.any(Number), voiced: false })
    // The numbers that decide a surprising length come back with it.
    expect(timed.json).toHaveProperty('pauseSeconds')
  })

  test('an agent can ask what a scene may hold, one type at a time', async () => {
    const { call } = await boot()
    const types = await call('list_block_types')
    const editor = types.json.find((t: { type: string }) => t.type === 'editor')
    expect(editor.fields).toContain('source')
    expect(editor.fields).toContain('files')

    const one = await call('block_schema', { type: 'editor' })
    expect(one.json.schema.properties.source).toBeDefined()
    // Every block type has a filled-in example, the editor's own.
    expect(one.json.example.type).toBe('editor')
    // And nothing else's: asking for one type does not hand over the rest.
    expect(JSON.stringify(one.json.schema)).not.toContain('stage3d')
  })

  test('a type nobody has is answered with the list rather than a bare miss', async () => {
    const { call } = await boot()
    const missed = await call('block_schema', { type: 'editr' })
    expect(missed.json.error).toContain('editr')
    expect(missed.json.types).toContain('editor')
  })

  test('the 3D kinds and the transitions come the same way', async () => {
    const { call } = await boot()
    const kinds = await call('list_actor_kinds')
    expect(kinds.json.map((k: { kind: string }) => k.kind)).toContain('measure')
    const vector = await call('actor_schema', { kind: 'vector' })
    expect(vector.json.schema.properties.from).toBeDefined()
    const transitions = await call('list_transitions')
    expect(transitions.json).toContain('fade')
  })

  test('every tool describes its arguments', async () => {
    const { mcp } = await boot()
    const tool = (name: string) => mcp.getTools().find((t) => t.name === name)!
    expect(JSON.stringify(tool('create_project').inputSchema)).toContain('preset')
    expect(JSON.stringify(tool('update_project').inputSchema)).toContain('baseVersion')
    expect(JSON.stringify(tool('render_project').inputSchema)).toContain('format')
    expect(JSON.stringify(tool('render_project').inputSchema)).toContain('slug')
  })

  test('an agent can read the history and put a project back', async () => {
    const { call } = await boot()
    const made = await call('create_project', { name: 'Hist', preset: 'python-objects' })
    const { slug } = made.json
    const read = await call('get_project', { slug })
    await call('update_project', {
      slug,
      project: { ...read.json.project, name: 'Renamed' },
      baseVersion: read.json.version,
    })
    const history = await call('list_history', { slug })
    expect(history.json.older).toBe(false)
    expect(history.json.revisions.map((r: { source: string }) => r.source)).toEqual([
      'agent',
      expect.any(String),
    ])
    const older = await call('list_history', { slug, before: history.json.revisions[0].id })
    expect(older.json.revisions.length).toBe(1)
    const restored = await call('restore_revision', { slug, id: older.json.revisions[0].id })
    expect(restored.isError).toBe(false)
    expect(restored.json.version).toBe(read.json.version)
    expect((await call('get_project', { slug })).json.project.name).toBe('Hist')
  })

  test('an agent can start from a preset, read it, and change it', async () => {
    const { call } = await boot()
    const made = await call('create_project', { name: 'Py Ad', preset: 'python-objects' })
    expect(made.isError).toBe(false)
    const read = await call('get_project', { slug: made.json.slug })
    expect(read.json.project.scenes[0].id).toBe('hook')
    const saved = await call('update_project', {
      slug: made.json.slug,
      project: { ...read.json.project, name: 'Renamed' },
      baseVersion: read.json.version,
    })
    expect(saved.isError).toBe(false)
    expect((await call('get_project', { slug: made.json.slug })).json.project.name).toBe('Renamed')
  })

  test('project_schema describes project.json', async () => {
    const { call } = await boot()
    const { json } = await call('project_schema')
    expect(json.properties.scenes).toBeDefined()
    expect(json.properties.theme).toBeDefined()
  })

  test('a stale update is an error the agent can read', async () => {
    const { call } = await boot()
    const { json: made } = await call('create_project', { name: 'Demo' })
    const res = await call('update_project', {
      slug: made.slug,
      project: starterProject('X'),
      baseVersion: 'old',
    })
    expect(res.isError).toBe(true)
    expect(res.json.current).toMatch(/^[0-9a-f]{64}$/)
  })

  test('custom code an agent adds is not trusted, and will not render', async () => {
    const { call } = await boot()
    const { json: made } = await call('create_project', { name: 'Demo' })
    const { json: read } = await call('get_project', { slug: made.slug })
    const saved = await call('update_project', {
      slug: made.slug,
      project: custom('export function draw() {}'),
      baseVersion: read.version,
    })
    expect(saved.json.trusted).toBe(false)
    const render = await call('render_project', {
      slug: made.slug,
      format: '16:9',
      driver: fake.name,
    })
    expect(render.isError).toBe(true)
    expect(render.text).toMatch(/trust/)
  })

  test('an agent editing a trusted project loses its trust; the editor does not', async () => {
    const { call, http } = await boot()
    const { json: made } = await call('create_project', { name: 'Demo' })
    const url = `/api/v1/projects/${made.slug}`
    const editor = { 'x-formercial-editor': '1' }
    let { version } = (await http.get(url)).body
    ;({ version } = (
      await http
        .put(url)
        .set(editor)
        .send({ project: custom('export function draw() {}'), baseVersion: version })
        .expect(200)
    ).body)
    // The project's first code is not trusted just by being saved: a project with
    // none has no hash and counts as trusted, and that must not carry onto code.
    expect((await http.get(url)).body.trusted).toBe(false)
    await http.post(`${url}/trust`).send({ trusted: true, version }).expect(204)
    expect((await http.get(url)).body.trusted).toBe(true)

    const edited = await http
      .put(url)
      .set(editor)
      .send({ project: custom('export function draw(t) { t }'), baseVersion: version })
      .expect(200)
    expect(edited.body.trusted).toBe(true)

    const byAgent = await call('update_project', {
      slug: made.slug,
      project: custom('export function draw() { fetch("//evil") }'),
      baseVersion: edited.body.version,
    })
    expect(byAgent.json.trusted).toBe(false)
    expect((await http.get(url)).body.trusted).toBe(false)
  })

  test('a save without the editor mark does not keep trust either', async () => {
    const { http, call } = await boot()
    const { json: made } = await call('create_project', { name: 'Demo' })
    const url = `/api/v1/projects/${made.slug}`
    const { version } = (await http.get(url)).body
    const res = await http
      .put(url)
      .send({ project: custom('export function draw() {}'), baseVersion: version })
      .expect(200)
    expect(res.body.trusted).toBe(false)
  })

  test('render_project queues and reports through get_renders', async () => {
    const { call } = await boot()
    const { json: made } = await call('create_project', { name: 'Demo' })
    const res = await call('render_project', { slug: made.slug, format: '16:9', driver: fake.name })
    expect(res.text).toMatch(/Accepted/)
    expect(res.json.jobs[0].format).toBe('16:9')
    const { json } = await call('get_renders', { slug: made.slug })
    expect(json.jobs).toHaveLength(1)
  })
})

describe('renderOrigin', () => {
  const req = (host: string, tool?: string, localPort = 5555) => ({
    headers: { host, ...(tool ? { 'x-mcp-tool': tool } : {}) },
    socket: { localPort },
  })

  test('a browser request uses the port it connected to, whatever Host says', () => {
    expect(renderOrigin(req('localhost:9'), 3000)).toBe('http://127.0.0.1:5555')
  })
  test('a tool call uses the port the client reached, from Host', () => {
    expect(renderOrigin(req('localhost:3911', 'render_project'), 3000)).toBe(
      'http://127.0.0.1:3911',
    )
  })
  test('a tool call with no port in Host (stdio) uses the configured port', () => {
    expect(renderOrigin(req('localhost', 'render_project'), 3000)).toBe('http://127.0.0.1:3000')
  })
})
