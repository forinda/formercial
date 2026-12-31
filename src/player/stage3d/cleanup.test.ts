// @vitest-environment happy-dom
import * as THREE from 'three'
import { describe, expect, test, vi } from 'vitest'
import { parseProject } from '@/core/project/project'
import { resolveTimeline } from '@/core/project/timeline'
import { createPlayer, sceneNeeds } from '../player'
import { disposeRenderer, disposeScene, resurface } from './stage'

const spy = (o: THREE.EventDispatcher<{ dispose: object }>) => {
  const fn = vi.fn()
  o.addEventListener('dispose', fn)
  return fn
}

describe('releasing a 3D scene', () => {
  test('frees geometry, the material, and every texture it uses', () => {
    const map = new THREE.Texture()
    const normalMap = new THREE.Texture()
    const material = new THREE.MeshStandardMaterial({ map, normalMap })
    const geometry = new THREE.BoxGeometry()
    const scene = new THREE.Scene()
    scene.add(new THREE.Mesh(geometry, material))
    const spies = [map, normalMap, material, geometry].map(spy)
    disposeScene(scene)
    for (const fn of spies) expect(fn).toHaveBeenCalledOnce()
  })

  test('frees the background and lighting environment', () => {
    const scene = new THREE.Scene()
    const background = new THREE.Texture()
    const environment = new THREE.Texture()
    scene.background = background
    scene.environment = environment
    const spies = [background, environment].map(spy)
    disposeScene(scene)
    for (const fn of spies) expect(fn).toHaveBeenCalledOnce()
  })
})

describe('a player closed while a block is loading', () => {
  test('still runs cleanup that arrives after it closed', async () => {
    const late = vi.fn()
    let finish = () => {}
    const stage = await import('./stage')
    const mount = vi.spyOn(stage, 'mountStage').mockImplementation(
      (_canvas, _block, ctx) =>
        new Promise((done) => {
          finish = () => {
            ctx.onDestroy(late)
            done(() => {})
          }
        }),
    )
    const project = parseProject({
      version: 1,
      name: 'x',
      formats: ['16:9'],
      voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
      theme: {
        colors: {
          bg: '#000',
          panel: '#000',
          line: '#000',
          fg: '#fff',
          muted: '#fff',
          accent: '#fff',
          good: '#fff',
          bad: '#fff',
        },
        fonts: { display: 'A', body: 'B', mono: 'C' },
      },
      scenes: [{ id: 's', kind: 'blocks', caption: '', blocks: [{ type: 'stage3d', actors: [] }] }],
    })
    const host = document.createElement('div')
    const player = createPlayer(host, project, resolveTimeline(project, {}, sceneNeeds), '16:9')
    await vi.waitFor(() => expect(mount).toHaveBeenCalled())
    player.destroy()
    expect(late).not.toHaveBeenCalled()
    finish()
    await player.loaded()
    expect(late).toHaveBeenCalledOnce()
    mount.mockRestore()
  })
})

describe('releasing the shared renderer', () => {
  test('letting it go is safe before anything has built it', () => {
    // Nothing in a render calls this: the renderer is wanted for the life of the
    // page. It exists for a host that mounts and unmounts stages, whose program
    // cache otherwise grows for the life of the session.
    expect(() => disposeRenderer()).not.toThrow()
  })

  test('it can be let go more than once', () => {
    disposeRenderer()
    expect(() => disposeRenderer()).not.toThrow()
  })
})

describe('the room that lights a studio', () => {
  test('its geometry is freed once it has been baked', () => {
    // RoomEnvironment is built, baked into the PMREM texture, and finished
    // with. Left alone it was one scene's worth of geometry leaked per mount.
    const room = new THREE.Scene()
    const geometry = new THREE.BoxGeometry()
    room.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()))
    const freed = spy(geometry)
    disposeScene(room)
    expect(freed).toHaveBeenCalledOnce()
  })
})

describe("laying a project's materials over a model", () => {
  const model = (material: THREE.Material) => {
    const root = new THREE.Group()
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), material))
    return root
  }

  test('it changes what was asked for and leaves the rest alone', () => {
    const map = new THREE.Texture()
    const material = new THREE.MeshPhysicalMaterial({ map, roughness: 0.2, metalness: 0.9 })
    resurface(model(material), { color: '#ff0000' })
    expect(material.color.getHexString()).toBe('ff0000')
    // The model keeps its own textures and everything else the exporter set:
    // this is a recolour, not a replacement.
    expect(material.map).toBe(map)
    expect(material.roughness).toBe(0.2)
    expect(material.metalness).toBe(0.9)
  })

  test('glass is told it is see-through, or it reads as solid black', () => {
    const material = new THREE.MeshPhysicalMaterial()
    resurface(model(material), { through: 0.9, ior: 1.33 })
    expect(material.transmission).toBe(0.9)
    expect(material.ior).toBe(1.33)
    // The renderer lets nothing through a material that has not said so.
    expect(material.transparent).toBe(true)
  })

  test('a material shared by several meshes is written once', () => {
    const material = new THREE.MeshPhysicalMaterial()
    const root = new THREE.Group()
    const geometry = new THREE.BoxGeometry()
    for (let i = 0; i < 3; i++) root.add(new THREE.Mesh(geometry, material))
    let writes = 0
    const watched = new Proxy(material, {
      set(target, key, value) {
        if (key === 'needsUpdate') writes++
        return Reflect.set(target, key, value)
      },
    })
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = watched
    })
    resurface(root, { metal: 1 })
    expect(writes).toBe(1)
  })

  test('a mesh with several materials has all of them laid over', () => {
    const a = new THREE.MeshPhysicalMaterial()
    const b = new THREE.MeshPhysicalMaterial()
    const root = new THREE.Group()
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), [a, b]))
    resurface(root, { sheen: 0.5 })
    expect([a.sheen, b.sheen]).toEqual([0.5, 0.5])
  })

  test('nothing written means nothing changed', () => {
    const material = new THREE.MeshPhysicalMaterial({ roughness: 0.3 })
    resurface(model(material), {})
    expect(material.roughness).toBe(0.3)
  })
})
