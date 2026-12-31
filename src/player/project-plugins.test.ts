// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { PLUGIN_API } from '@/core/plugin-id'
import { parseProject, type Project } from '@/core/project/project'
import { customHash } from '@/core/storage/trust'
import { resolveTimeline } from '@/core/project/timeline'
import { DEFAULT_THEME } from '@/core/project/project'
import { createPlayer, sceneNeeds } from './player'
import { compilePlugin, projectPlugins } from './project-plugins'

const GAUGE = `
export const css = '.gauge { color: red }'
export function needs(b) { return (b.at ?? 0) + 2 }
export function mount(root, b, ctx) {
  const el = document.createElement('div')
  el.className = 'gauge'
  root.append(el)
  return (local) => { el.textContent = String(b.props.label) + ':' + local.toFixed(1) }
}
`

const project = (plugins: unknown[], blocks: unknown[] = []): Project =>
  parseProject({
    version: 1,
    name: 'n',
    formats: ['16:9'],
    theme: DEFAULT_THEME,
    voice: { tts: 'edge-tts', rate: '+0%' },
    plugins,
    scenes: [{ id: 's1', kind: 'blocks', caption: 'hi', blocks }],
  })

const spec = (over: Record<string, unknown> = {}) => ({
  use: 'myorg/gauge',
  api: PLUGIN_API,
  script: GAUGE,
  ...over,
})

const play = (p: Project, trusted: boolean) => {
  const host = document.createElement('div')
  document.body.append(host)
  const player = createPlayer(host, p, resolveTimeline(p, {}, sceneNeeds), '16:9', { trusted })
  // Each scene draws inside its own shadow root, which is where a plugin's markup
  // and CSS are confined.
  const scene = () => host.querySelector<HTMLElement>('[data-scene="s1"]')!.shadowRoot!.innerHTML
  return { host, player, scene }
}

describe('a block a project brings with it', () => {
  test('it draws, once the project is trusted', () => {
    const p = project([spec()], [{ type: 'plugin', use: 'myorg/gauge', props: { label: 'Speed' } }])
    const { player, scene } = play(p, true)
    player.frame(0.5)
    expect(scene()).toContain('Speed:')
    expect(player.errors.size, [...player.errors.values()].join()).toBe(0)
  })

  test('nothing of it runs until then', () => {
    // The whole point of the gate: an untrusted project's script is never
    // compiled, so there is nothing for it to do on the way past.
    const p = project(
      [
        spec({
          script: `export function mount(){ globalThis.__ranUntrusted = true; return () => {} }`,
        }),
      ],
      [{ type: 'plugin', use: 'myorg/gauge', props: {} }],
    )
    const { player, scene } = play(p, false)
    player.frame(0)
    expect((globalThis as { __ranUntrusted?: boolean }).__ranUntrusted).toBeUndefined()
    // And it says so on screen rather than leaving a gap.
    expect(scene()).toContain('No plugin')
    expect(player.locked).toContain('s1/myorg/gauge')
  })

  test('trust is tied to the script, so a changed one has to be trusted again', () => {
    const before = customHash(project([spec()]))
    expect(before).not.toBeNull()
    expect(customHash(project([spec({ script: `${GAUGE}\n// one more line` })]))).not.toBe(before)
    // A project carrying no code at all still needs no trust.
    expect(customHash(project([]))).toBeNull()
  })

  test('what a plugin is given is trusted too, not only its script', () => {
    // A script is the code; its props are what the code acts on. A plugin whose
    // author wrote fetch(b.props.url) is doing what it was trusted to do, so a
    // pulled change to that url must ask again rather than redirect a plugin the
    // user already trusted.
    const fetches = spec({
      script: 'export function mount(r, b) { fetch(b.props.url); return () => {} }',
    })
    const to = (url: string) =>
      customHash(project([fetches], [{ type: 'plugin', use: 'myorg/gauge', props: { url } }]))
    expect(to('https://ok.example/x')).not.toBe(to('https://elsewhere.example/x'))
  })

  test('a plugin written for another API version is refused', () => {
    expect(() => compilePlugin(spec({ api: PLUGIN_API + 1 }))).toThrow('plugin API')
    expect(() => compilePlugin(spec({ use: 'gauge' }))).toThrow('needs a scope')
    expect(() => compilePlugin(spec({ use: 'formercial/gauge' }))).toThrow('reserved')
  })

  test('one bad plugin does not stop the rest of the project drawing', () => {
    const p = project(
      [spec({ use: 'myorg/broken', script: 'export const nope = 1' }), spec()],
      [
        { type: 'plugin', use: 'myorg/broken', props: {} },
        { type: 'plugin', use: 'myorg/gauge', props: { label: 'Ok' } },
      ],
    )
    const { player, scene } = play(p, true)
    player.frame(0.5)
    expect(scene()).toContain('Ok:')
    expect(scene()).toContain('No plugin')
    expect([...player.errors.keys()]).toContain('plugin myorg/broken')
  })

  test('its CSS goes in the scene, not on the page', () => {
    const { blocks } = projectPlugins(project([spec()]))
    expect(blocks.get('myorg/gauge')?.css).toBe('.gauge { color: red }')
    const { scene } = play(
      project([spec()], [{ type: 'plugin', use: 'myorg/gauge', props: { label: 'x' } }]),
      true,
    )
    // Inside the scene's own <style>, which lives in its shadow root.
    expect(scene()).toContain('.gauge { color: red }')
    expect(document.head.innerHTML).not.toContain('.gauge { color: red }')
  })
})
