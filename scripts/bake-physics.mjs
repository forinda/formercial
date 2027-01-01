#!/usr/bin/env node
/**
 * Run a scene's physics once and write down what happened.
 *
 * The solver lives here and nowhere else. Every frame of a render is a pure
 * function of its time, and frames are drawn out of order and in parallel
 * segments, so an iterative solver stepped per frame is disqualified: frame
 * 600 drawn first would not match frame 600 drawn after 599. This runs the
 * simulation once, at author time, and writes a table of poses beside the
 * project. The render only ever reads that table.
 *
 * It is a script and not a CLI command on purpose. Rapier is a devDependency,
 * and the published headless renderer depends on three and zod and nothing
 * else; a solver imported from `src/` would end up in the tarball whether or
 * not a project ever used it.
 *
 *   node scripts/bake-physics.mjs <project-dir> [--force]
 *
 * Usage: the bake is skipped when the stamp matches, so running it again after
 * editing anything else costs nothing.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Samples are written to six decimals: a micrometre, and half the file size. */
const PLACES = 6
/**
 * Solver steps per sample written down.
 *
 * The step is derived from the scene's own `rate` rather than fixed, so a
 * sample always lands exactly on the time it claims to be. A fixed 240 Hz
 * step divides evenly into 60 samples a second but not into 100: each sample
 * would quietly be 1/120 apart while the reader still spaced them 1/100, and
 * a one-second fall would land a metre and a half out.
 *
 * ponytail: four is enough for a stack of small boxes to settle instead of
 * jittering. If a scene ever needs finer, this becomes a field.
 */
const SUBSTEPS = 4

const round = (n) => Number(n.toFixed(PLACES))

/** The same shape the project schema allows, because the id becomes a filename. */
const SCENE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/

/**
 * What the schema fills in when a field is left out.
 *
 * This script reads project.json as plain JSON: the schema is TypeScript and
 * there is no loader here that could import it. So the defaults are written
 * twice, and `src/core/physics/bake-defaults.test.ts` fails the moment the two
 * copies disagree. Without them a sparse but perfectly valid project bakes to
 * a table with no `rate`, which the reader then refuses.
 */
export const PHYSICS_DEFAULTS = { gravity: -9.81, bounce: 0.1, friction: 0.7, rate: 60 }
export const ACTOR_DEFAULTS = { position: [0, 0, 0], rotate: 0, tilt: 0, roll: 0, scale: 1 }

/** A project's own values over the defaults, so the rest of this sees one shape. */
export function withDefaults(physics, actors) {
  const full = { ...PHYSICS_DEFAULTS, ...physics }
  for (const [key, value] of Object.entries(full))
    if (key !== 'bodies' && typeof value !== 'number')
      throw new Error(`physics.${key} should be a number, not ${JSON.stringify(value)}`)
  if (!Array.isArray(full.bodies) || !full.bodies.length)
    throw new Error('physics.bodies should list at least one actor')
  return {
    physics: full,
    actors: actors.map((a) => {
      const actor = { ...ACTOR_DEFAULTS, ...a }
      if (!Array.isArray(actor.position) || actor.position.length !== 3)
        throw new Error(`"${actor.id}" has no usable position`)
      // Parented actors are refused rather than simulated: see bakeOne.
      return actor
    }),
  }
}

/** What the bake depends on. Anything else about the project may change freely. */
export function stampOf(physics, actors) {
  const bodies = new Set(physics.bodies)
  // Every actor, not only the bodies: the scenery is what they land on, so
  // moving the bin changes where everything ends up.
  const relevant = actors
    .map((a) => ({
      id: a.id,
      body: bodies.has(a.id),
      position: a.position,
      rotate: a.rotate,
      tilt: a.tilt,
      roll: a.roll,
      // Everything shapeOf reads, or a box resized from 1 to 6 keeps the old
      // table: the stamp would not have moved, so the bake would be skipped.
      scale: a.scale,
      size: a.size,
      radius: a.radius,
      height: a.height,
      kind: a.kind,
      parent: a.parent,
      hidden: a.hidden ?? false,
    }))
    .sort((x, y) => (x.id < y.id ? -1 : 1))
  return createHash('sha256')
    .update(JSON.stringify({ physics, relevant, substeps: SUBSTEPS, places: PLACES }))
    .digest('hex')
    .slice(0, 16)
}

const triple = (s) => (Array.isArray(s) ? s : [s, s, s])

/**
 * The space a body takes up, from whatever its kind calls its dimensions.
 *
 * `scale` is a multiplier on top of those, not the dimensions themselves: a
 * box is `size`, a sphere is `radius`, and reading `scale` alone gives every
 * actor a one-unit cube whatever it is drawn as. That is wrong in the
 * direction that matters — a heap of 0.7 boxes would collide as if they were
 * 1.0, so they settle on contacts the picture does not show.
 *
 * ponytail: everything but a sphere collides as a box. For the cases a solver
 * is actually for — a heap collapsing, dominoes, things tumbling into a bin —
 * a box is what the contact looks like, and a convex hull per kind is a great
 * deal of work to make a cone topple slightly differently.
 */
export function shapeOf(actor) {
  const [sx, sy, sz] = triple(actor.scale ?? 1).map((v) => Math.max(1e-6, Math.abs(v)))
  if (actor.kind === 'sphere' || actor.kind === 'disc')
    return { ball: Math.max(1e-3, actor.radius * Math.max(sx, sy, sz)) }
  const size = Array.isArray(actor.size)
    ? actor.size
    : actor.radius !== undefined
      ? [actor.radius * 2, actor.height ?? actor.radius * 2, actor.radius * 2]
      : // A kind that declares no dimensions of its own: one unit, scaled.
        [1, 1, 1]
  const [x, y, z] = [size[0] * sx, size[1] * sy, size[2] * sz]
  return {
    x: Math.max(1e-3, Math.abs(x) / 2),
    y: Math.max(1e-3, Math.abs(y) / 2),
    z: Math.max(1e-3, Math.abs(z) / 2),
  }
}

/** Degrees to a quaternion, in the YXZ order the stage applies. */
export function quatOf(actor) {
  const [h, p, b] = [actor.rotate, actor.tilt, actor.roll].map((d) => ((d ?? 0) * Math.PI) / 360)
  const [sh, ch, sp, cp, sb, cb] = [
    Math.sin(h),
    Math.cos(h),
    Math.sin(p),
    Math.cos(p),
    Math.sin(b),
    Math.cos(b),
  ]
  return {
    x: ch * sp * cb + sh * cp * sb,
    y: sh * cp * cb - ch * sp * sb,
    z: ch * cp * sb - sh * sp * cb,
    w: ch * cp * cb + sh * sp * sb,
  }
}

/**
 * Every stage3d block in a project that asks to be baked.
 *
 * Keyed by the scene alone, not by the block's place in it. The player has to
 * name the same file to read it back, and a block's index is the one thing it
 * cannot know: the list it is mounted from has already had the blocks for
 * other shapes filtered out of it. A scene asking for two bakes is refused
 * here rather than quietly given one.
 */
export function bakeJobs(project) {
  const jobs = []
  for (const scene of project.scenes ?? []) {
    // The id becomes a filename, and this reads project.json as plain JSON
    // rather than through the schema, so nothing upstream has checked it yet.
    // An id of "../../etc/x" would write outside the project folder.
    if (typeof scene.id !== 'string' || !SCENE_ID.test(scene.id))
      throw new Error(`"${scene.id}" is not a usable scene id`)
    const physical = (scene.blocks ?? []).filter((b) => b.type === 'stage3d' && b.physics)
    if (physical.length > 1)
      throw new Error(
        `scene "${scene.id}" has ${physical.length} 3D blocks asking for physics, and a scene can ` +
          'bake one. Put the bodies in one block, or split them across scenes.',
      )
    if (physical.length === 1) jobs.push({ key: scene.id, scene: scene.id, block: physical[0] })
  }
  return jobs
}

async function bakeOne(RAPIER, block) {
  const { physics, actors } = withDefaults(block.physics, block.actors)
  const bodies = new Set(physics.bodies)
  // An actor's position is relative to its parent, and the renderer keeps that
  // hierarchy. Simulating a local position as a world one puts the body or the
  // thing it lands on somewhere else entirely, so this refuses rather than
  // bakes a fall through a shelf that is drawn in the right place.
  const parented = actors.filter((a) => a.parent !== undefined).map((a) => a.id)
  if (parented.length)
    throw new Error(
      `a scene with physics cannot have actors that sit on other actors: ${parented.join(', ')}. ` +
        'Give them their own positions instead.',
    )
  const missing = physics.bodies.filter((id) => !actors.some((a) => a.id === id))
  if (missing.length)
    throw new Error(`physics names actors this scene has not got: ${missing.join(', ')}`)

  const step = 1 / (physics.rate * SUBSTEPS)
  const world = new RAPIER.World({ x: 0, y: physics.gravity, z: 0 })
  world.timestep = step

  // The ground. Thick and wide, because a thin plane is what bodies tunnel
  // through at the speed a two-second fall reaches.
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(500, 0.5, 500).setFriction(physics.friction),
    world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0)),
  )

  const handles = []
  for (const actor of actors) {
    // Hidden scenery is not there to land on. A hidden *body* still falls:
    // it may be revealed part-way through, and leaving it out writes a table
    // with no poses under its name, which the reader rejects outright.
    if (actor.hidden && !bodies.has(actor.id)) continue
    const shape = shapeOf(actor)
    const [x, y, z] = actor.position
    const q = quatOf(actor)
    const desc = bodies.has(actor.id)
      ? RAPIER.RigidBodyDesc.dynamic()
      : RAPIER.RigidBodyDesc.fixed()
    const rb = world.createRigidBody(desc.setTranslation(x, y, z).setRotation(q))
    const collider =
      shape.ball !== undefined
        ? RAPIER.ColliderDesc.ball(shape.ball)
        : RAPIER.ColliderDesc.cuboid(shape.x, shape.y, shape.z)
    world.createCollider(collider.setRestitution(physics.bounce).setFriction(physics.friction), rb)
    if (bodies.has(actor.id)) handles.push({ id: actor.id, rb })
  }

  const rate = physics.rate
  const samples = Math.round(physics.seconds * rate) + 1
  const out = {}
  for (const { id } of handles) out[id] = []
  const record = () => {
    for (const { id, rb } of handles) {
      const t = rb.translation()
      const r = rb.rotation()
      out[id].push({
        p: [round(t.x), round(t.y), round(t.z)],
        q: [round(r.x), round(r.y), round(r.z), round(r.w)],
      })
    }
  }
  record()
  for (let i = 1; i < samples; i++) {
    for (let s = 0; s < SUBSTEPS; s++) world.step()
    record()
  }
  world.free()
  return { rate, seconds: physics.seconds, bodies: out }
}

/** A table already on disk, or nothing if it is absent or not readable. */
async function readTable(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
}

export async function bake(dir, { force = false, log = console.log } = {}) {
  const projectFile = join(dir, 'project.json')
  const project = JSON.parse(await readFile(projectFile, 'utf8'))
  const jobs = bakeJobs(project)
  const bakeDir = join(dir, 'bake')
  if (!jobs.length) {
    // Physics removed from the last scene that had it: the tables left behind
    // would be read by nothing and restored by a copy of the project folder.
    if (existsSync(bakeDir)) await rm(bakeDir, { recursive: true, force: true })
    log('nothing in this project asks for physics')
    return { baked: [], skipped: [] }
  }

  const { default: RAPIER } = await import('@dimforge/rapier3d-compat')
  await RAPIER.init()
  await mkdir(bakeDir, { recursive: true })

  const baked = []
  const skipped = []
  const wanted = new Set()
  for (const job of jobs) {
    const { physics, actors } = withDefaults(job.block.physics, job.block.actors)
    const stamp = stampOf(physics, actors)
    // The name is the scene's, not the stamp's, so the player can fetch it
    // without knowing how the stamp is computed: the hash lives in this file
    // and nowhere else, and two implementations of it cannot disagree.
    const name = `${job.key}.json`
    wanted.add(name)
    const existing = await readTable(join(bakeDir, name))
    if (!force && existing?.stamp === stamp) {
      skipped.push(job.key)
      continue
    }
    const started = Date.now()
    const table = await bakeOne(RAPIER, job.block)
    await writeFile(join(bakeDir, name), JSON.stringify({ ...table, stamp }))
    baked.push(job.key)
    log(
      `baked ${job.key}: ${physics.bodies.length} bodies, ${physics.seconds}s, ` +
        `${Date.now() - started}ms`,
    )
  }
  // A table for a scene that no longer asks for physics is read by nothing,
  // and would come back with any copy of the project folder.
  for (const file of await readdir(bakeDir))
    if (file.endsWith('.json') && !wanted.has(file)) await rm(join(bakeDir, file))
  for (const key of skipped) log(`${key} is already baked for these inputs`)
  return { baked, skipped }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const dir = args.find((a) => !a.startsWith('--'))
  if (!dir) {
    console.error('usage: node scripts/bake-physics.mjs <project-dir> [--force]')
    process.exit(2)
  }
  await bake(dir, { force: args.includes('--force') })
  console.log(`bake up to date for ${basename(dir)}`)
}
