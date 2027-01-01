// Draws a stage3d block with Three.js. This file loads on demand, because the
// library is large and most projects never use 3D. Each frame comes from stageAt,
// so any moment can be drawn in any order.
import { type BakedTable, isBakedTable } from '@/core/physics/baked'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { LATHE_MAX_SAMPLES } from '@/core/project/project'
import type { BlockCtx } from '../blocks'
import { type Built, actorBuilder, registerActorBuilder } from './actors'
import { buildFlow } from './flow'
import { buildGraph } from './graph'
import { buildLogo } from './logo'
import { buildTrail, buildVector } from './overlay'
import { buildAngle, buildAxes, buildMeasure } from './measure'
import { buildParticles } from './particles'
import { buildPlot } from './plot'
import { textTexture as texture } from './text'
import { isDecoderUrl, modelMayLoad } from './model-url'
import { CLIPS, makePerson } from './person'
import {
  bokehAt,
  clipProblem,
  stageAt,
  stageProblems,
  type ActorState,
  type Stage3d,
  type StageState,
  cameraOf,
} from './timeline'

type Actor = Stage3d['actors'][number]
type Surface = {
  color: string
  rough: number
  metal: number
  coat: number
  glow: number
  through: number
  ior: number
  thickness: number
  sheen: number
  iridescence: number
  anisotropy: number
}

/** The same settings, each one optional: what a model's materials are overlaid with. */
type ModelSurface = Partial<Surface>

// Browsers allow few WebGL contexts, and a project can have many 3D scenes, so
// they all share one and copy each finished frame into their own canvas.
let shared: THREE.WebGLRenderer | undefined

/**
 * How much bigger than the frame the 3D canvas is drawn.
 *
 * 2 everywhere: the gain is confined to the 3D canvas and composited
 * transforms, which is why it is set on the renderer and not on the page.
 */
const SUPERSAMPLE = 2

/**
 * Whether the GL backend is software, in which case the frame is drawn at 1x.
 *
 * Four times the pixels is four times the work, and on SwiftShader - which the
 * plain chromium driver falls back to, having no GPU flags - that is paid by a
 * renderer already about ten times slower per frame. Supersampling there buys a
 * little smoothness for a lot of minutes.
 */
let softwareGl = false

function renderer() {
  if (!shared) {
    shared = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    shared.shadowMap.enabled = true
    shared.shadowMap.type = THREE.PCFSoftShadowMap
    shared.toneMapping = THREE.ACESFilmicToneMapping
    // Said once, because the difference is about an order of magnitude per 3D
    // frame and there was no way to tell which one you got: only the nvenc
    // driver passes GPU flags, so a plain chromium render quietly falls back to
    // SwiftShader. Quality is the same either way; speed is not.
    report(shared)
  }
  return shared
}

/** What the renderer says it is running on, once per session. */
function report(gl: THREE.WebGLRenderer) {
  try {
    const ctx = gl.getContext()
    const info = ctx.getExtension('WEBGL_debug_renderer_info')
    const name = info
      ? String(ctx.getParameter(info.UNMASKED_RENDERER_WEBGL))
      : String(ctx.getParameter(ctx.RENDERER))
    const software = /swiftshader|llvmpipe|software/i.test(name)
    softwareGl = software
    console.info(
      `formercial 3D: ${name}${software ? ' — software rendering, about 10x slower per frame' : ''}`,
    )
  } catch {
    // A backend that will not say is not worth failing a render over.
  }
}

/**
 * Let go of the shared renderer and its program cache.
 *
 * Nothing in a render calls this - the renderer is wanted for the life of the
 * page - but the program cache grows for the life of the session, so a host
 * that mounts and unmounts stages (the editor, the tests) needs a way out.
 */
export function disposeRenderer() {
  shared?.dispose()
  shared = undefined
  softwareGl = false
}

const standard = (color: string, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o })
const surface = (s: Surface) =>
  new THREE.MeshPhysicalMaterial({
    color: s.color,
    roughness: s.rough,
    metalness: s.metal,
    clearcoat: s.coat,
    clearcoatRoughness: 0.08,
    emissive: s.glow > 0 ? s.color : '#000000',
    emissiveIntensity: s.glow,
    transmission: s.through,
    ior: s.ior,
    // Glass with no thickness refracts nothing; a pane is meant to be flat, so
    // this is the author's to set rather than guessed from the geometry.
    thickness: s.thickness,
    sheen: s.sheen,
    // The sheen layer is tinted by this and defaults to black, which is a sheen
    // that cannot be seen: velvet asked for and nothing drawn.
    sheenColor: '#ffffff',
    iridescence: s.iridescence,
    anisotropy: s.anisotropy,
    // Transmission reads as solid black without it: the material has to know it
    // is see-through before the renderer will let anything through.
    transparent: s.through > 0,
  })

/**
 * The same material as a physical one, so the physical settings reach the shader.
 *
 * An ordinary glTF material is a MeshStandardMaterial, and three only feeds
 * clearcoat, transmission, sheen and the rest to the shader when the material
 * says it is physical: setting them on a standard material through a cast
 * changes the object and nothing on screen. A probe confirmed it — clearcoat 0.8
 * assigned to a loaded material left its uniform at 0.
 *
 * Copied with MeshStandardMaterial's own copy, which carries every map and
 * setting across and leaves the physical ones at their defaults. It also writes
 * the standard material's `defines`, so the PHYSICAL one is put back after.
 *
 * Kept per source material, not per mesh: meshes sharing one material still
 * share the replacement.
 */
function physical(
  material: THREE.Material,
  swapped: Map<THREE.Material, THREE.MeshPhysicalMaterial>,
): THREE.MeshPhysicalMaterial {
  const already = material as THREE.MeshPhysicalMaterial
  if (already.isMeshPhysicalMaterial) return already
  const seen = swapped.get(material)
  if (seen) return seen
  const next = new THREE.MeshPhysicalMaterial()
  THREE.MeshStandardMaterial.prototype.copy.call(next, material)
  next.defines = { STANDARD: '', PHYSICAL: '' }
  swapped.set(material, next)
  // The original is this model's own and nothing else holds it now.
  material.dispose()
  return next
}

/**
 * Lay a project's material settings over the ones a model arrived with.
 *
 * Only what is written is changed, so textures, normal maps and everything else
 * the exporter set survive. Written per material and not per mesh, because
 * several meshes usually share one and it would otherwise be reassigned once
 * for each of them.
 */
export function resurface(root: THREE.Object3D, over: ModelSurface) {
  const swapped = new Map<THREE.Material, THREE.MeshPhysicalMaterial>()
  const done = new Set<THREE.Material>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const [i, material] of list.entries()) {
      if (!material) continue
      const m = physical(material, swapped)
      if (m !== material) {
        if (Array.isArray(mesh.material)) mesh.material[i] = m
        else mesh.material = m
      }
      if (done.has(m)) continue
      done.add(m)
      if (over.color !== undefined) m.color = new THREE.Color(over.color)
      if (over.rough !== undefined) m.roughness = over.rough
      if (over.metal !== undefined) m.metalness = over.metal
      if (over.coat !== undefined) m.clearcoat = over.coat
      if (over.glow !== undefined) {
        m.emissive = new THREE.Color(over.color ?? m.color)
        m.emissiveIntensity = over.glow
      }
      if (over.through !== undefined) {
        m.transmission = over.through
        m.transparent = over.through > 0
      }
      if (over.ior !== undefined) m.ior = over.ior
      if (over.thickness !== undefined) m.thickness = over.thickness
      if (over.sheen !== undefined) {
        m.sheen = over.sheen
        // Same black default as a new material: a model that never had a sheen
        // has no colour for one either.
        if (m.sheenColor.getHex() === 0x000000) m.sheenColor = new THREE.Color('#ffffff')
      }
      if (over.iridescence !== undefined) m.iridescence = over.iridescence
      if (over.anisotropy !== undefined) m.anisotropy = over.anisotropy
      m.needsUpdate = true
    }
  })
}
function mesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  const o = new THREE.Mesh(geo, m)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  parent.add(o)
  return o
}
const box = (
  p: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
) => mesh(p, new THREE.BoxGeometry(w, h, d), m, x, y, z)

/** A box with rounded corners: car bodies and doors. */
function rounded(w: number, h: number, d: number, r: number) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2)
  s.lineTo(w / 2 - r, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
  s.lineTo(w / 2, h / 2 - r)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
  s.lineTo(-w / 2 + r, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
  s.lineTo(-w / 2, -h / 2 + r)
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  const g = new THREE.ExtrudeGeometry(s, {
    depth: d - 0.1,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 3,
    curveSegments: 8,
  })
  g.translate(0, 0, -(d - 0.1) / 2)
  return g
}

function buildCar(color: string): Built {
  const root = new THREE.Group()
  const paint = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.2,
  })
  const glass = new THREE.MeshPhysicalMaterial({ color: '#20323f', roughness: 0.1, clearcoat: 1 })
  mesh(root, rounded(4.4, 0.72, 2, 0.26), paint, 0, 0.72, 0)
  mesh(root, rounded(2.55, 0.68, 1.75, 0.24), glass, -0.25, 1.32, 0)
  mesh(root, rounded(2.62, 0.1, 1.8, 0.04), paint, -0.25, 1.68, 0)
  const lamp = standard('#fff5c8', { emissive: '#ffeaa0', emissiveIntensity: 1 })
  for (const z of [-0.65, 0.65]) box(root, 0.05, 0.16, 0.42, lamp, 2.24, 0.74, z)
  const wheels: THREE.Group[] = []
  for (const x of [-1.35, 1.35]) {
    for (const z of [-1, 1]) {
      const w = new THREE.Group()
      w.position.set(x, 0.38, z)
      root.add(w)
      mesh(w, new THREE.CylinderGeometry(0.38, 0.38, 0.28, 24), standard('#101012')).rotation.x =
        Math.PI / 2
      mesh(
        w,
        new THREE.CylinderGeometry(0.18, 0.18, 0.3, 6),
        standard('#c9ccd2', { metalness: 0.7, roughness: 0.3 }),
      ).rotation.x = Math.PI / 2
      wheels.push(w)
    }
  }
  const door = new THREE.Group()
  door.position.set(0.45, 0.38, 1.02)
  root.add(door)
  mesh(door, rounded(1.45, 0.88, 0.07, 0.08), paint, -0.72, 0.42, 0)
  return {
    root,
    update(s) {
      door.rotation.y = -1.15 * s.open
      for (const w of wheels) w.rotation.z = -s.travelled / 0.38
    },
  }
}

function buildBuilding(a: Extract<Actor, { kind: 'building' }>, font: string): Built {
  // The origin is on the ground at the front door, so it's easy to walk someone there.
  const root = new THREE.Group()
  const walls = standard(a.color)
  const roof = standard(a.roof)
  const white = standard('#f4f1e8')
  box(root, 13, 5, 7, walls, 0, 2.6, -3.5)
  box(root, 14, 0.42, 8, roof, 0, 5.3, -3.5)
  const shape = new THREE.Shape([
    new THREE.Vector2(-7.2, 0),
    new THREE.Vector2(7.2, 0),
    new THREE.Vector2(0, 1.7),
  ])
  mesh(
    root,
    new THREE.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false }),
    walls,
    0,
    5.5,
    -0.9,
  )
  for (const x of [-5.4, -3.2, 3.2, 5.4])
    mesh(root, new THREE.CylinderGeometry(0.3, 0.34, 4.7, 24), white, x, 2.65, 0.5)
  for (const [i, z] of [1.75, 1.28, 0.8].entries())
    box(root, 9.2 - i * 0.2, 0.15 * (i + 1), 0.5, white, 0, 0.12 + 0.075 * (i + 1), z)
  if (a.label) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: texture(880, 200, (c) => {
          c.fillStyle = '#5a3a1a'
          c.font = `bold 150px "${font}", serif`
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.fillText(a.label, 440, 108, 840)
        }),
      }),
    )
    sign.position.set(0, 6, 0.32)
    root.add(sign)
  }
  box(root, 2, 3, 0.04, standard('#101116'), 0, 1.75, 0.03)
  box(root, 2.3, 0.14, 0.12, standard('#b68a3c'), 0, 3.3, 0.03)
  const hinge = new THREE.Group()
  hinge.position.set(-1, 0.25, 0.06)
  root.add(hinge)
  box(hinge, 2, 3, 0.09, standard(a.roof), 1, 1.5, 0)
  return { root, update: (s) => void (hinge.rotation.y = -1.8 * s.open) }
}

function buildTree(): Built {
  const root = new THREE.Group()
  mesh(root, new THREE.CylinderGeometry(0.17, 0.22, 1.3, 8), standard('#65432a'), 0, 0.65, 0)
  mesh(
    root,
    new THREE.ConeGeometry(1.25, 2.3, 8),
    standard('#2c7d55', { flatShading: true }),
    0,
    2.3,
    0,
  )
  mesh(
    root,
    new THREE.ConeGeometry(0.95, 1.9, 8),
    standard('#3a9465', { flatShading: true }),
    0,
    3.3,
    0,
  )
  return { root }
}

function buildLamp(): Built {
  const root = new THREE.Group()
  mesh(root, new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8), standard('#33363b'), 0, 1.65, 0)
  mesh(
    root,
    new THREE.SphereGeometry(0.18, 12, 10),
    standard('#fff0b0', { emissive: '#ffe08a', emissiveIntensity: 0.6 }),
    0,
    3.3,
    0,
  )
  return { root }
}

function buildRoad(a: Extract<Actor, { kind: 'road' }>): Built {
  const root = new THREE.Group()
  box(root, a.length, 0.04, a.width, standard('#46494f'), 0, 0.01, 0).castShadow = false
  const paint = standard('#f1eccf')
  for (let x = -a.length / 2; x < a.length / 2; x += 4)
    box(root, 1.9, 0.02, 0.16, paint, x, 0.04, 0).castShadow = false
  return { root }
}

function buildLathe(a: Extract<Actor, { kind: 'lathe' }>, font: string, body: string): Built {
  const root = new THREE.Group()
  const curve = new THREE.CatmullRomCurve3(
    a.profile.map(([r, y]) => new THREE.Vector3(r, y, 0)),
    false,
    'catmullrom',
    0.12,
  )
  const points = curve
    .getPoints(Math.min(a.profile.length * 12, LATHE_MAX_SAMPLES))
    .map((p) => new THREE.Vector2(Math.max(0, p.x), p.y))
  mesh(root, new THREE.LatheGeometry(points, 128), surface(a))
  const l = a.label
  if (l) {
    // As wide as the shape at the label's height, just proud of the surface.
    const widest = Math.max(
      ...points.filter((p) => Math.abs(p.y - l.y) <= l.height / 2).map((p) => p.x),
      0.1,
    )
    const art = texture(2048, 640, (c) => {
      c.fillStyle = l.paper
      c.fillRect(0, 0, 2048, 640)
      c.strokeStyle = l.ink
      c.fillStyle = l.ink
      c.lineWidth = 8
      c.textAlign = 'center'
      // Printed twice, front and back, so it never turns to a blank side.
      for (const x of [0, 1024]) {
        c.strokeRect(x + 60, 48, 904, 544)
        c.font = `bold 140px "${font}", serif`
        c.fillText(l.text, x + 512, 320, 840)
        if (l.sub) {
          c.font = `46px "${body}", sans-serif`
          c.fillText(l.sub, x + 512, 416, 840)
        }
      }
    })
    const r = widest + 0.012
    const band = mesh(
      root,
      new THREE.CylinderGeometry(r, r, l.height, 128, 1, true),
      standard('#ffffff', { map: art, roughness: 0.6 }),
      0,
      l.y,
      0,
    )
    // So that the printed front faces forward at rotate 0.
    band.rotation.y = -Math.PI / 2
    band.castShadow = false
  }
  return { root }
}

/** Plays clips from time alone, blending between two of them. */
class Animator {
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root)
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip)
      action.play()
      this.actions.set(clip.name, action)
    }
  }
  names = () => [...this.actions.keys()]
  pose(clip: ActorState['clip']) {
    for (const [name, action] of this.actions) {
      const now = clip?.name === name
      const before = clip?.from?.name === name && clip.blend < 1
      action.enabled = now || before
      const duration = action.getClip().duration
      const time = now ? clip!.time : before ? clip!.from!.time : 0
      action.time = ((time % duration) + duration) % duration
      action.setEffectiveWeight(
        now ? (clip!.from?.name === name ? 1 : clip!.blend) : before ? 1 - clip!.blend : 0,
      )
    }
    this.mixer.update(0)
  }
}

function buildPerson(a: Extract<Actor, { kind: 'person' }>): Built {
  const root = makePerson(a)
  return { root, mixer: new Animator(root, CLIPS) }
}

/**
 * A GLTF loader that can read what exporters actually produce.
 *
 * Blender's "compress" checkbox is DRACO, nearly every optimised Sketchfab
 * asset is DRACO or Meshopt, and compressed textures are KTX2. Without the
 * three decoders each of those failed with one generic error, so a model either
 * happened to be exported exactly right or could not be used at all.
 *
 * The decoders are the copies inside the installed three package, served by
 * ThreeController: DRACO and KTX2 fetch theirs at runtime by a fixed filename,
 * so they cannot be bundled. Meshopt is a module and is simply imported.
 *
 * Built per model rather than kept: a loader holds its decoder's worker, and a
 * project with one model should not pay for a decoder it never uses.
 */
function loader(manager: THREE.LoadingManager): GLTFLoader {
  const gltf = new GLTFLoader(manager)
  gltf.setDRACOLoader(new DRACOLoader(manager).setDecoderPath('/three/draco/'))
  gltf.setKTX2Loader(
    new KTX2Loader(manager).setTranscoderPath('/three/basis/').detectSupport(renderer()),
  )
  gltf.setMeshoptDecoder(MeshoptDecoder)
  return gltf
}

async function buildModel(a: Extract<Actor, { kind: 'model' }>, ctx: BlockCtx): Promise<Built> {
  const manager = new THREE.LoadingManager()
  const own = ctx.fileUrl(a.path)
  manager.setURLModifier((url) => {
    // The decoders load through this manager too, and they are the app's own
    // files rather than anything the model named.
    if (isDecoderUrl(url, location.href)) return url
    if (!modelMayLoad(url, own, location.href)) throw new Error('points outside the file')
    return url
  })
  const gltf = await loader(manager)
    .loadAsync(own)
    .catch(() => {
      throw new Error(
        `can't load ${a.path}: it's missing, damaged, or is a .gltf with its data and textures ` +
          `beside it. Only a self-contained .glb works here — export it as one, or pack it with ` +
          `gltf-pack.`,
      )
    })
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true
  })
  if (a.surface) resurface(gltf.scene, a.surface)
  return {
    root: gltf.scene,
    ...(gltf.animations.length ? { mixer: new Animator(gltf.scene, gltf.animations) } : {}),
  }
}

/** Registers one built-in, keeping its own variant's type inside the body. */
function forKind<K extends Actor['kind']>(
  kind: K,
  build: (a: Extract<Actor, { kind: K }>, ctx: BlockCtx) => Built | Promise<Built>,
) {
  registerActorBuilder(kind, (a, ctx) => build(a as Extract<Actor, { kind: K }>, ctx))
}

/** A single mesh on its own group, which is what the five primitives come to. */
function solid(geometry: THREE.BufferGeometry, a: Surface): Built {
  const root = new THREE.Group()
  mesh(root, geometry, surface(a))
  return { root }
}

forKind('box', (a) => solid(new THREE.BoxGeometry(...a.size), a))
forKind('cylinder', (a) => solid(new THREE.CylinderGeometry(a.radius, a.radius, a.height, 48), a))
forKind('cone', (a) => solid(new THREE.ConeGeometry(a.radius, a.height, 32), a))
forKind('sphere', (a) => solid(new THREE.SphereGeometry(a.radius, 32, 24), a))
forKind('disc', (a) => {
  const root = new THREE.Group()
  const d = mesh(root, new THREE.CircleGeometry(a.radius, 64), surface(a))
  d.rotation.x = -Math.PI / 2
  d.castShadow = false
  return { root }
})
forKind('lathe', (a, ctx) => buildLathe(a, ctx.theme.fonts.display, ctx.theme.fonts.body))
forKind('road', (a) => buildRoad(a))
forKind('flow', (a) => buildFlow(a))
forKind('graph', (a, ctx) => buildGraph(a, ctx.theme.fonts.body, ctx.theme.colors.fg))
forKind('vector', (a) => buildVector(a))
forKind('measure', (a, ctx) => buildMeasure(a, ctx.theme.fonts.body))
forKind('angle', (a, ctx) => buildAngle(a, ctx.theme.fonts.body))
forKind('axes', (a, ctx) => buildAxes(a, ctx.theme.fonts.body))
forKind('plot', (a, ctx) => buildPlot(a, ctx.theme.fonts.body, ctx.theme.colors.fg))
forKind('particles', (a) => buildParticles(a))
forKind('trail', (a) => buildTrail(a))
forKind('building', (a, ctx) => buildBuilding(a, ctx.theme.fonts.display))
forKind('car', (a) => buildCar(a.color))
forKind('person', (a) => buildPerson(a))
forKind('tree', () => buildTree())
forKind('lamp', () => buildLamp())
forKind('model', (a, ctx) => buildModel(a, ctx))
forKind('logo', async (a, ctx) => {
  const file = await fetch(ctx.fileUrl(a.path))
    .then(
      (r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))),
      () => Promise.reject(new Error('could not be read')),
    )
    .catch((e: Error) => {
      throw new Error(`can't load ${a.path}: it ${e.message}`)
    })
  return buildLogo(file, a, surface(a))
})

/**
 * The table `kick formercial bake` wrote for this scene.
 *
 * A scene that asks for physics and has no table is an error and not an empty
 * stage: the bodies would sit wherever they were placed, in mid-air, which
 * reads as the solver having done nothing rather than as never having been
 * run.
 */
async function loadBake(ctx: BlockCtx, physics: { bodies: string[] }): Promise<BakedTable> {
  const path = `bake/${ctx.scene}.json`
  const said = (why: string) =>
    new Error(
      `this scene's physics have not been baked: ${path} ${why}. Run ` +
        '`node scripts/bake-physics.mjs <project-dir>` and render again.',
    )
  const res = await fetch(ctx.fileUrl(path)).catch(() => undefined)
  if (!res?.ok) throw said('could not be read')
  const table: unknown = await res.json().catch(() => undefined)
  if (!isBakedTable(table)) throw said('is not a table this build can read')
  const missing = physics.bodies.filter((id) => !table.bodies[id])
  // A body added to the scene after the last bake: the table is real, and has
  // nothing to say about this one.
  if (missing.length) throw said(`has no poses for ${missing.join(', ')}, so it is out of date`)
  return table
}

function buildActor(a: Actor, ctx: BlockCtx): Built | Promise<Built> {
  const build = actorBuilder(a.kind)
  // The schema would have refused an unregistered kind, so this means a plugin
  // registered a shape and no builder. Better said here than drawn as nothing.
  if (!build) throw new Error(`the actor kind "${a.kind}" has no builder`)
  return build(a, ctx, THREE)
}

/**
 * The light around everything, baked for the renderer.
 *
 * An HDRI when the project gives one, and the built-in room otherwise. There is
 * no third option: a PBR material with nothing around it reads black in its
 * metal and reflects nothing, which is what made loaded models look wrong under
 * every mode but `studio`.
 */
async function environment(
  gl: THREE.WebGLRenderer,
  file: string | undefined,
  url: (p: string) => string,
): Promise<THREE.WebGLRenderTarget> {
  const pmrem = new THREE.PMREMGenerator(gl)
  try {
    if (file) {
      // .exr and .hdr are different formats with the same job; the schema allows
      // both, so both are read.
      const Loader = file.endsWith('.exr') ? EXRLoader : RGBELoader
      const map = await new Loader().loadAsync(url(file))
      map.mapping = THREE.EquirectangularReflectionMapping
      const baked = pmrem.fromEquirectangular(map)
      // The equirectangular original is finished with once it is baked.
      map.dispose()
      return baked
    }
    const room = new RoomEnvironment()
    const baked = pmrem.fromScene(room, 0.03)
    // The room is built, baked, and finished with: left alone it is one scene's
    // worth of geometry leaked per mount.
    disposeScene(room as unknown as THREE.Scene)
    return baked
  } finally {
    pmrem.dispose()
  }
}

/**
 * How much of that light each mode takes.
 *
 * `studio` is lit by the environment and nothing else, so it takes all of it.
 * `day` and `night` already have a sun and a hemisphere light balanced against
 * each other, and adding a full environment on top of those would wash them
 * out: these are enough to put a reflection in metal and a sheen on glass
 * without changing what the mode looks like.
 */
const ENV_INTENSITY: Record<Stage3d['world']['light'], number> = {
  studio: 1,
  day: 0.6,
  night: 0.35,
}

function lightWorld(
  scene: THREE.Scene,
  world: Stage3d['world'],
  target: THREE.Vector3,
  gl: THREE.WebGLRenderer,
  env: THREE.Texture,
) {
  const sun = new THREE.DirectionalLight('#fff1dd', 3.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 5
  sun.shadow.bias = -0.0005
  const reach = world.shadowReach
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    far: reach * 5,
  })
  sun.position.copy(target).add(new THREE.Vector3(-0.55, 1, 0.55).multiplyScalar(reach))
  sun.target.position.copy(target)
  scene.add(sun, sun.target)
  if (world.light === 'day') scene.add(new THREE.HemisphereLight('#dcecff', '#7f9c65', 1.5))
  if (world.light === 'night') {
    scene.add(new THREE.HemisphereLight('#c6c0ff', '#4a3a68', 2.4))
    sun.intensity = 3.4
  }
  // Every mode, not only studio. Metals read black and nothing reflects without
  // something around them, which is the single biggest reason a loaded model
  // looked wrong here.
  scene.environment = env
  scene.environmentIntensity = ENV_INTENSITY[world.light]
  if (world.light === 'studio') sun.intensity = 1.5
  const [top, bottom] = world.gradient ?? []
  scene.background =
    top && bottom
      ? texture(16, 512, (c) => {
          const g = c.createLinearGradient(0, 0, 0, 512)
          g.addColorStop(0, top)
          g.addColorStop(1, bottom)
          c.fillStyle = g
          c.fillRect(0, 0, 16, 512)
        })
      : new THREE.Color(world.background)
  if (world.floor) {
    const f = mesh(scene, new THREE.CircleGeometry(200, 64), standard(world.floor), 0, -0.02, 0)
    f.rotation.x = -Math.PI / 2
    f.castShadow = false
  }
}

/** Frees what a scene holds on the GPU. Disposing a material leaves its textures, so those go too. */
export function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    m.geometry?.dispose()
    m.skeleton?.dispose()
    for (const material of [m.material].flat()) {
      if (!material) continue
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose()
      }
      material.dispose()
    }
    ;(o as THREE.DirectionalLight).shadow?.dispose()
  })
  scene.environment?.dispose()
  if (scene.background instanceof THREE.Texture) scene.background.dispose()
}

/**
 * Hang each actor that names a `parent` off that actor, instead of the scene.
 *
 * Once, before the first frame, and never in a draw: a re-parent at draw time is
 * state, and state is what frame-order independence cannot have. The hierarchy
 * is a pure function of the project, so this is settled by the time anything is
 * drawn — three then composes the two transforms itself, and `stageAt` keeps
 * giving each actor the same local transform, now measured inside its parent.
 *
 * A parent that does not exist is left alone: stageProblems has already refused
 * the block by name, and this must not be the thing that throws.
 */
export function attachParents(
  built: { actor: { id: string; parent?: string }; root: THREE.Object3D }[],
) {
  const roots = new Map(built.map((p) => [p.actor.id, p.root]))
  for (const { actor, root } of built) {
    const parent = actor.parent === undefined ? undefined : roots.get(actor.parent)
    if (parent) parent.add(root)
  }
}

/** Builds the scene, and returns what draws it at a time in seconds. */
export async function mountStage(canvas: HTMLCanvasElement, b: Stage3d, ctx: BlockCtx) {
  const problems = stageProblems(b)
  if (problems.length) throw new Error(`3D scene: ${problems.join('; ')}`)
  const { display, body } = ctx.theme.fonts
  await Promise.all([
    document.fonts?.load(`bold 150px "${display}"`),
    document.fonts?.load(`46px "${body}"`),
  ])

  const gl = renderer()
  const scene = new THREE.Scene()
  const startCamera = cameraOf(b)
  // Awaited before the first frame, like every other asset: mountStage is what
  // ctx.wait holds the render on, so nothing here can arrive late and make one
  // frame differ from the same frame drawn again.
  // The target and not just its texture: disposing the texture leaves the
  // framebuffer it is attached to, and that is per mounted stage.
  const env = await environment(gl, b.world.env, (p) => ctx.fileUrl(p))
  lightWorld(scene, b.world, new THREE.Vector3(...startCamera.target), gl, env.texture)
  // Wait for all of them, so a failed model doesn't leave the others to load unowned.
  const pieces = await Promise.allSettled(
    b.actors.map(async (a) => {
      const piece = await buildActor(a, ctx)
      scene.add(piece.root)
      return { actor: a, ...piece }
    }),
  )
  ctx.onDestroy(() => {
    disposeScene(scene)
    env.dispose()
  })
  const failed = pieces.find((p) => p.status === 'rejected')
  if (failed) throw failed.reason
  const built = pieces.flatMap((p) => (p.status === 'fulfilled' ? [p.value] : []))
  attachParents(built)
  for (const { actor, mixer } of built) {
    const problem = clipProblem(b.timeline, actor.id, mixer?.names() ?? [])
    if (problem) throw new Error(`3D scene: ${problem}`)
  }
  const aspect = ctx.width / ctx.height
  const camera: THREE.OrthographicCamera | THREE.PerspectiveCamera =
    startCamera.view === 'isometric'
      ? new THREE.OrthographicCamera()
      : new THREE.PerspectiveCamera()
  camera.near = 0.1
  camera.far = 400
  const copy = canvas.getContext('2d')!
  // Loaded only when a scene asks for it: the passes are another 120 kB of
  // lookup textures on top of three itself, and most 3D scenes want none of them.
  const chain = b.world.post
    ? await import('./post').then(({ postChain }) =>
        postChain(gl, scene, camera, b.world.post!, ctx.width, ctx.height),
      )
    : undefined
  if (chain) ctx.onDestroy(() => chain.composer.dispose())
  let ratio = 0

  // Read once, at mount, and never during a frame: the table is the whole
  // reason a solver is not running here, and fetching it per frame would put
  // the render back at the mercy of when a response arrived.
  const baked = b.physics ? await loadBake(ctx, b.physics) : undefined

  return (seconds: number) => {
    const state = stageAt(b, seconds, baked)
    // One answer per moment asked for, shared by every overlay in this frame
    // and thrown away with it: a trail and the arrow on the same actor ask for
    // many of the same times, and a stage is not cheap to work out. Held for
    // the frame only, so nothing carries from one to the next.
    const seen = new Map<number, StageState>([[seconds, state]])
    const sample = (t: number) => {
      const had = seen.get(t)
      if (had) return had
      const made = stageAt(b, t, baked)
      seen.set(t, made)
      return made
    }
    for (const { actor, root, update, mixer, tick, watch } of built) {
      const s = state.actors.get(actor.id)!
      root.position.set(...s.position)
      // YXZ and not three's default XYZ: turn, then tilt, then roll, which is
      // what `look` solves for and the only order in which a tilt is about the
      // actor's own side-to-side axis rather than the world's. In XYZ the turn
      // happens after the tilt, so a tilted actor turning sweeps its nose
      // through a cone instead of panning.
      root.rotation.order = 'YXZ'
      root.rotation.set(s.tilt, s.rotate, s.roll)
      root.scale.set(...s.scale)
      root.visible = s.visible
      update?.(s)
      mixer?.pose(s.clip)
      // Scene time, not a step: what it sets is a function of this moment.
      tick?.(seconds)
      watch?.(seconds, sample)
    }
    // `size` and `fov` describe the 16:9 picture. Other shapes keep the same width,
    // so nothing is cut off the sides of a tall frame.
    const wide = 16 / 9
    const zoom = ctx.format === '9:16' ? startCamera.tallZoom : 1
    if (camera instanceof THREE.OrthographicCamera) {
      const halfWidth = (state.camera.size * wide) / 2 / zoom
      camera.left = -halfWidth
      camera.right = halfWidth
      camera.top = halfWidth / aspect
      camera.bottom = -halfWidth / aspect
    } else {
      const across = (Math.tan(THREE.MathUtils.degToRad(state.camera.fov) / 2) * wide) / zoom
      camera.aspect = aspect
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(across / aspect))
    }
    camera.position.set(...state.camera.position)
    camera.lookAt(...state.camera.target)
    camera.updateProjectionMatrix()
    // Every renderer setting this scene depends on is set here, on every frame,
    // and nothing is left from the frame before. One renderer is shared by every
    // 3D scene in a project and frames are drawn in whatever order the segments
    // hand out, so a setting written once at mount would be read by scenes that
    // never asked for it, and a frame would depend on which frame preceded it.
    // Nothing leaks today - but only because the handful of settings in use
    // happen to be re-set here. Anything per-scene added later (a composer
    // target, clipping planes, a shadow-map size) belongs in this block, or the
    // render stops being a pure function of its time without anything failing.
    gl.setSize(ctx.width, ctx.height, false)
    // Supersampled here and not page-wide: deviceScaleFactor: 2 costs +156% per
    // frame and text already gets grayscale antialiasing at 1x, so the 3D canvas
    // is the only part of the frame that gains from it.
    const want = softwareGl ? 1 : SUPERSAMPLE
    gl.setPixelRatio(want)
    gl.toneMappingExposure = b.world.exposure
    if (chain) {
      // Only when it changes: setting it resizes every target in the chain, and
      // it changes at most once, when the first frame finds out the GL is
      // software and drops the supersample.
      if (ratio !== want) {
        chain.composer.setPixelRatio(want)
        ratio = want
      }
      if (chain.bokeh) {
        const dof = bokehAt(b.world.post!, state.camera)
        // BokehPass types its uniforms as a plain object, so each is reached by
        // name rather than through a shape three does not declare.
        const u = chain.bokeh.uniforms as Record<string, { value: number }>
        u.focus.value = dof.focus
        u.aperture.value = dof.aperture
        u.maxblur.value = dof.maxblur
      }
      if (chain.film) chain.film.uniforms.time.value = seconds
      // 0, so the grain's own clock never advances: the line above is its time.
      chain.composer.render(0)
    } else gl.render(scene, camera)
    // Drawn down to the frame's own size, which is where the supersampling
    // actually happens: without the destination size the oversized buffer would
    // be copied pixel for pixel and the frame would be a crop of the top-left
    // corner of the scene.
    copy.drawImage(gl.domElement, 0, 0, canvas.width, canvas.height)
  }
}
