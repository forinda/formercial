import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, test } from 'node:test'
import { bake, bakeJobs, quatOf, shapeOf, stampOf, withDefaults } from './bake-physics.mjs'

const dirs = []
const workdir = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bake-test-'))
  dirs.push(dir)
  return dir
}
after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
})

const actor = (id, position, extra = {}) => ({
  id,
  kind: 'box',
  size: [1, 1, 1],
  position,
  rotate: 0,
  tilt: 0,
  roll: 0,
  scale: 1,
  ...extra,
})

const project = (physics, actors) => ({
  scenes: [{ id: 'heap', blocks: [{ type: 'stage3d', actors, physics }] }],
})

const PHYSICS = {
  bodies: ['a', 'b'],
  seconds: 1.5,
  gravity: -9.81,
  bounce: 0.1,
  friction: 0.7,
  rate: 60,
}

const write = async (dir, value) =>
  writeFile(join(dir, 'project.json'), JSON.stringify(value, null, 2))

describe('what asks to be baked', () => {
  test('only stage3d blocks that declare physics', () => {
    const jobs = bakeJobs({
      scenes: [
        { id: 'one', blocks: [{ type: 'text' }, { type: 'stage3d', actors: [] }] },
        { id: 'two', blocks: [{ type: 'stage3d', actors: [], physics: PHYSICS }] },
      ],
    })
    assert.deepEqual(
      jobs.map((j) => j.key),
      ['two'],
    )
  })

  test('two bakes in one scene are refused, not silently merged', () => {
    // The player reads the table back by the scene's name, so a second one
    // would have to overwrite the first. Better said than found in the output.
    assert.throws(
      () =>
        bakeJobs({
          scenes: [
            {
              id: 'one',
              blocks: [
                { type: 'stage3d', actors: [], physics: PHYSICS },
                { type: 'stage3d', actors: [], physics: PHYSICS },
              ],
            },
          ],
        }),
      /a scene can bake one/,
    )
  })
})

describe('the stamp', () => {
  const actors = [actor('a', [0, 3, 0]), actor('b', [0, 5, 0]), actor('bin', [0, 0, 0])]

  test('the same inputs give the same stamp', () => {
    assert.equal(stampOf(PHYSICS, actors), stampOf(PHYSICS, actors))
  })

  test('the order actors are written in does not change it', () => {
    assert.equal(stampOf(PHYSICS, actors), stampOf(PHYSICS, [...actors].reverse()))
  })

  test('moving the scenery changes it, because the bodies land on it', () => {
    const moved = actors.map((a) => (a.id === 'bin' ? actor('bin', [0, 0, 2]) : a))
    assert.notEqual(stampOf(PHYSICS, actors), stampOf(PHYSICS, moved))
  })

  test('a different gravity changes it', () => {
    assert.notEqual(stampOf(PHYSICS, actors), stampOf({ ...PHYSICS, gravity: -1.6 }, actors))
  })
})

describe('a body’s shape and pose', () => {
  test('a box collides at the size it is drawn, not at its scale', () => {
    // The bug this replaced: reading `scale` alone made every actor a one-unit
    // cube, so a heap of 0.7 boxes settled on contacts the picture never showed.
    assert.deepEqual(shapeOf(actor('a', [0, 0, 0], { size: [2, 4, 6] })), { x: 1, y: 2, z: 3 })
  })

  test('scale multiplies the size rather than replacing it', () => {
    assert.deepEqual(shapeOf(actor('a', [0, 0, 0], { size: [2, 2, 2], scale: 3 })), {
      x: 3,
      y: 3,
      z: 3,
    })
  })

  test('a sphere is a ball, at its radius', () => {
    assert.deepEqual(shapeOf(actor('s', [0, 0, 0], { kind: 'sphere', radius: 0.8 })), { ball: 0.8 })
  })

  test('a zero scale is not a zero-size collider', () => {
    // Rapier will not build one, and the scene would fail to bake at all.
    const shape = shapeOf(actor('a', [0, 0, 0], { size: [1, 1, 1], scale: 0 }))
    for (const v of Object.values(shape)) assert.ok(v > 0, 'every extent is positive')
  })

  test('no rotation is the identity quaternion', () => {
    const q = quatOf(actor('a', [0, 0, 0]))
    assert.ok(Math.abs(q.w - 1) < 1e-12)
    for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(q[k]) < 1e-12)
  })

  test('a rotation stays a unit quaternion', () => {
    const q = quatOf(actor('a', [0, 0, 0], { rotate: 37, tilt: -12, roll: 80 }))
    assert.ok(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-12)
  })
})

describe('baking a project', () => {
  test('a body falls, lands, and stops on the ground', async () => {
    const dir = await workdir()
    await write(dir, project({ ...PHYSICS, bodies: ['a'], seconds: 2 }, [actor('a', [0, 6, 0])]))
    await bake(dir, { log: () => {} })
    const table = JSON.parse(await readFile(join(dir, 'bake', 'heap.json'), 'utf8'))

    assert.equal(table.rate, 60)
    assert.equal(table.bodies.a.length, 121, 'one sample per frame, plus the first')
    const y = table.bodies.a.map((s) => s.p[1])
    assert.ok(Math.abs(y[0] - 6) < 1e-6, 'starts where it was placed')
    assert.ok(y.at(-1) < 1, 'ends on the ground')
    // A box of scale 1 rests with its centre half a unit up. Through the floor
    // is the failure that matters: it means the ground was missed entirely.
    assert.ok(y.at(-1) > 0.4, `rests on the ground, not through it (${y.at(-1)})`)
    // Not monotonic: bounce 0.1 means it does come back up a little, which is
    // the point of the setting. What must hold is that it never gets back above
    // where it was dropped from, and that it is still by the end.
    assert.ok(Math.max(...y) <= 6 + 1e-6, 'never rises above where it started')
    const last = y.slice(-12)
    assert.ok(Math.max(...last) - Math.min(...last) < 0.01, 'has settled by the end')
  })

  test('the same project bakes to the same bytes', async () => {
    // The whole design rests on this: a bake that differed between machines
    // would make a render differ from itself.
    const one = await workdir()
    const two = await workdir()
    const p = project({ ...PHYSICS, seconds: 1 }, [
      actor('a', [0.1, 4, 0], { rotate: 20, tilt: 15 }),
      actor('b', [-0.1, 6, 0.05], { roll: 30 }),
    ])
    await write(one, p)
    await write(two, p)
    await bake(one, { log: () => {} })
    await bake(two, { log: () => {} })
    assert.equal(
      await readFile(join(one, 'bake', 'heap.json'), 'utf8'),
      await readFile(join(two, 'bake', 'heap.json'), 'utf8'),
    )
  })

  test('a second run skips the work, and --force does it again', async () => {
    const dir = await workdir()
    await write(dir, project({ ...PHYSICS, bodies: ['a'], seconds: 0.5 }, [actor('a', [0, 3, 0])]))
    assert.deepEqual((await bake(dir, { log: () => {} })).baked, ['heap'])
    const again = await bake(dir, { log: () => {} })
    assert.deepEqual(again.baked, [])
    assert.deepEqual(again.skipped, ['heap'])
    assert.deepEqual((await bake(dir, { force: true, log: () => {} })).baked, ['heap'])
  })

  test('changing an input bakes again on its own', async () => {
    const dir = await workdir()
    await write(dir, project({ ...PHYSICS, bodies: ['a'], seconds: 0.5 }, [actor('a', [0, 3, 0])]))
    await bake(dir, { log: () => {} })
    await write(dir, project({ ...PHYSICS, bodies: ['a'], seconds: 0.5 }, [actor('a', [0, 9, 0])]))
    assert.deepEqual((await bake(dir, { log: () => {} })).baked, ['heap'])
  })

  test('a table for a scene that no longer wants physics is cleared away', async () => {
    const dir = await workdir()
    await write(dir, project({ ...PHYSICS, bodies: ['a'], seconds: 0.5 }, [actor('a', [0, 3, 0])]))
    await bake(dir, { log: () => {} })
    await write(dir, { scenes: [{ id: 'heap', blocks: [{ type: 'stage3d', actors: [] }] }] })
    await bake(dir, { log: () => {} })
    assert.equal(
      await readdir(join(dir, 'bake')).then(
        (f) => f.length,
        () => 0,
      ),
      0,
    )
  })

  test('bodies land on the scenery rather than falling past it', async () => {
    const dir = await workdir()
    // A shelf four units up, and a body dropped onto it from above.
    await write(
      dir,
      project({ ...PHYSICS, bodies: ['a'], seconds: 2 }, [
        actor('a', [0, 8, 0]),
        actor('shelf', [0, 4, 0], { scale: [6, 0.5, 6] }),
      ]),
    )
    await bake(dir, { log: () => {} })
    const table = JSON.parse(await readFile(join(dir, 'bake', 'heap.json'), 'utf8'))
    const rest = table.bodies.a.at(-1).p[1]
    assert.ok(rest > 4, `rests on the shelf at ${rest}, not on the ground`)
  })
})

describe('a scene id becomes a filename', () => {
  test('one that would escape the project folder is refused', () => {
    // project.json is read as plain JSON, not through the schema, so this is
    // the only thing standing between a crafted id and a write outside `bake/`.
    for (const id of ['../../etc/passwd', 'a/b', '.', '', 'x'.repeat(64)])
      assert.throws(
        () =>
          bakeJobs({
            scenes: [{ id, blocks: [{ type: 'stage3d', actors: [], physics: PHYSICS }] }],
          }),
        /not a usable scene id/,
        `rejects ${JSON.stringify(id)}`,
      )
  })

  test('ordinary ids still pass', () => {
    for (const id of ['heap', 'scene-2', 'A_b9'])
      assert.equal(
        bakeJobs({
          scenes: [{ id, blocks: [{ type: 'stage3d', actors: [], physics: PHYSICS }] }],
        })[0].key,
        id,
      )
  })
})

describe('what the review found', () => {
  const base = [actor('a', [0, 3, 0]), actor('ground', [0, 0, 0], { size: [10, 0.5, 10] })]

  test('resizing a collider changes the stamp', () => {
    // It did not: `shapeOf` reads `size`, but the stamp only covered `scale`,
    // so a box grown from 1 to 6 kept the table it had and rested at the old
    // height. The bake reported a skip and nothing looked wrong.
    const big = base.map((a) => (a.id === 'a' ? actor('a', [0, 3, 0], { size: [2, 4, 6] }) : a))
    assert.notEqual(stampOf(PHYSICS, base), stampOf(PHYSICS, big))
  })

  test('a radius changes the stamp too', () => {
    const one = [actor('s', [0, 3, 0], { kind: 'sphere', radius: 0.5 })]
    const two = [actor('s', [0, 3, 0], { kind: 'sphere', radius: 2 })]
    assert.notEqual(stampOf(PHYSICS, one), stampOf(PHYSICS, two))
  })

  test('a sparse project gets the schema’s defaults', () => {
    const { physics, actors } = withDefaults({ bodies: ['a'], seconds: 1 }, [{ id: 'a' }])
    assert.equal(physics.rate, 60)
    assert.equal(physics.gravity, -9.81)
    assert.deepEqual(actors[0].position, [0, 0, 0])
    assert.equal(actors[0].scale, 1)
  })

  test('a body hidden at the start is still simulated', async () => {
    // Left out, the table has no poses under its name and the reader refuses
    // the whole scene — including a body a timeline action reveals later.
    const dir = await workdir()
    await write(
      dir,
      project({ ...PHYSICS, bodies: ['a'], seconds: 1 }, [actor('a', [0, 4, 0], { hidden: true })]),
    )
    await bake(dir, { log: () => {} })
    const table = JSON.parse(await readFile(join(dir, 'bake', 'heap.json'), 'utf8'))
    assert.ok(table.bodies.a?.length, 'the hidden body has poses')
  })

  test('an actor sitting on another actor is refused', async () => {
    // Its position is relative to the parent. Simulated as a world position it
    // lands somewhere the renderer never draws it.
    const dir = await workdir()
    await write(
      dir,
      project({ ...PHYSICS, bodies: ['a'], seconds: 1 }, [
        actor('rig', [10, 4, 0]),
        actor('a', [0, 3, 0]),
        actor('shelf', [-10, 0, 0], { parent: 'rig' }),
      ]),
    )
    await assert.rejects(bake(dir, { log: () => {} }), /sit on other actors: shelf/)
  })

  test('physics naming an actor the scene has not got is refused', async () => {
    const dir = await workdir()
    await write(
      dir,
      project({ ...PHYSICS, bodies: ['ghost'], seconds: 1 }, [actor('a', [0, 3, 0])]),
    )
    await assert.rejects(bake(dir, { log: () => {} }), /has not got: ghost/)
  })

  test('a sample lands on the time it claims, at any rate', async () => {
    // A fixed 240 Hz step divides into 60 but not into 100: each sample would
    // be 1/120 apart while the reader spaced them 1/100, so a one-second fall
    // finished a metre and a half above where it should.
    const dirs = {}
    for (const rate of [60, 100]) {
      const dir = await workdir()
      await write(
        dir,
        project({ ...PHYSICS, bodies: ['a'], seconds: 1, bounce: 0, rate }, [
          actor('a', [0, 40, 0]),
        ]),
      )
      await bake(dir, { log: () => {} })
      const t = JSON.parse(await readFile(join(dir, 'bake', 'heap.json'), 'utf8'))
      dirs[rate] = t.bodies.a.at(-1).p[1]
    }
    // One second of 9.81 from 40 is about 35.1, whatever the sample rate.
    for (const [rate, y] of Object.entries(dirs))
      assert.ok(Math.abs(y - 35.1) < 0.2, `rate ${rate} ended at ${y}, not about 35.1`)
    assert.ok(Math.abs(dirs[60] - dirs[100]) < 0.05, 'the two rates agree')
  })
})
