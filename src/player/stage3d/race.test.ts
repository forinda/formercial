import { describe, expect, test } from 'vitest'
import { parseProject, starterProject } from '@/core/project/project'
import { raceActions, stage3dLength, stageAt, stageProblems } from './timeline'

const block = (races: unknown[], actors: unknown[] = DEFAULT_ACTORS) => {
  const project = parseProject({
    ...starterProject('Race'),
    scenes: [
      {
        id: 's1',
        kind: 'blocks',
        caption: '',
        blocks: [{ type: 'stage3d', actors, timeline: [], races }],
      },
    ],
  })
  const scene = project.scenes[0]!
  if (scene.kind !== 'blocks') throw new Error('not a blocks scene')
  const b = scene.blocks[0]!
  if (b.type !== 'stage3d') throw new Error('not a stage3d block')
  return b
}

const DEFAULT_ACTORS = [
  { kind: 'box', id: 'pg', size: [1, 1, 1], position: [-6, 0.5, 0] },
  { kind: 'box', id: 'my', size: [1, 1, 1], position: [-6, 0.5, 2] },
  // Tall and thin, so going over actually drops it.
  { kind: 'box', id: 'sq', size: [1, 3, 0.6], position: [-6, 1.5, 4] },
]

const race = (over: Record<string, unknown> = {}) => ({
  at: 0,
  seconds: 4,
  runners: [
    { actor: 'pg', to: 8 },
    { actor: 'my', to: 3 },
    { actor: 'sq', to: -1 },
  ],
  ...over,
})

const at = (b: ReturnType<typeof block>, t: number, id: string) => stageAt(b, t).actors.get(id)!

describe('a race, as the actions anyone could have written', () => {
  test('each runner ends where it was told to, along the axis it runs on', () => {
    const b = block([race()])
    const end = stageAt(b, 4)
    expect(end.actors.get('pg')!.position[0]).toBeCloseTo(8, 6)
    expect(end.actors.get('my')!.position[0]).toBeCloseTo(3, 6)
    expect(end.actors.get('sq')!.position[0]).toBeCloseTo(-1, 6)
    // The other two axes are left where the actor was placed.
    expect(end.actors.get('my')!.position[2]).toBeCloseTo(2, 6)
  })

  test('they do not leave the line together', () => {
    // A field leaving together reads as a chart; raggedly, as a race.
    const b = block([race({ stagger: 0.5 })])
    const moved = (id: string) => at(b, 0.4, id).position[0] + 6
    expect(moved('pg')).toBeGreaterThan(0)
    expect(moved('my')).toBe(0)
    expect(moved('sq')).toBe(0)
  })

  test('the leader is ahead of the field for the whole run, not only at the end', () => {
    const b = block([race()])
    for (const t of [1, 2, 3]) {
      expect(at(b, t, 'pg').position[0]).toBeGreaterThan(at(b, t, 'my').position[0])
      expect(at(b, t, 'my').position[0]).toBeGreaterThan(at(b, t, 'sq').position[0])
    }
  })

  test('they lean into the run and stand up at the finish', () => {
    const b = block([race({ bank: 10 })])
    expect(at(b, 1.4, 'pg').roll).toBeCloseTo((10 * Math.PI) / 180, 6)
    expect(at(b, 4, 'pg').roll).toBeCloseTo(0, 6)
    // Whoever runs the other way leans the other way: the lean is into the
    // direction of travel, not a fixed tilt.
    const back = block([
      race({
        bank: 10,
        stagger: 0,
        runners: [
          { actor: 'pg', to: 8 },
          { actor: 'sq', to: -9 },
        ],
      }),
    ])
    expect(at(back, 1.4, 'sq').roll).toBeCloseTo((-10 * Math.PI) / 180, 6)
  })

  test('and lean not at all when asked not to', () => {
    const b = block([race({ bank: 0 })])
    for (const t of [0.5, 2, 4]) expect(at(b, t, 'pg').roll).toBe(0)
  })

  test('one that drops out falls on the square of the time, and tips over', () => {
    // No stagger, so the fall is the back half of the four seconds: 2 to 4.
    const b = block([
      race({
        stagger: 0,
        runners: [
          { actor: 'pg', to: 8 },
          { actor: 'sq', to: 1, fall: true },
        ],
      }),
    ])
    const y = (t: number) => at(b, t, 'sq').position[1]
    expect(y(2)).toBeCloseTo(1.5, 6)
    // On its side, resting on half its own depth: a 3-high, 0.6-deep box stood
    // on the ground at 1.5 comes to rest at 0.3, not at zero, which would bury
    // half of it in the floor.
    expect(y(4)).toBeCloseTo(0.3, 6)
    // Falling, not sinking: each half-second of the fall covers more ground
    // than the one before it, which is what the square of the time does.
    const steps = [0, 1, 2, 3].map((i) => y(2 + i * 0.5) - y(2.5 + i * 0.5))
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!)
    expect(at(b, 4, 'sq').tilt).toBeCloseTo((-80 * Math.PI) / 180, 6)
  })

  test('one whose origin is already on the ground only tips', () => {
    // A person is placed by the feet, so there is nothing to sink: the fall is
    // the going over, and dropping them any further buries them.
    const b = block(
      [
        race({
          stagger: 0,
          runners: [
            { actor: 'pg', to: 8 },
            { actor: 'walker', to: 1, fall: true },
          ],
        }),
      ],
      [
        { kind: 'box', id: 'pg', size: [1, 1, 1], position: [-6, 0.5, 0] },
        { kind: 'person', id: 'walker', position: [-6, 0, 2] },
      ],
    )
    expect(at(b, 4, 'walker').position[1]).toBeCloseTo(0, 6)
    expect(at(b, 4, 'walker').tilt).toBeCloseTo((-80 * Math.PI) / 180, 6)
  })

  test('the camera can follow whoever finishes furthest along', () => {
    const b = block([race({ follow: true })])
    expect(stageAt(b, 4).camera.target[0]).toBeCloseTo(8, 6)
    // Off by default: a camera move nobody asked for is a camera move nobody wants.
    expect(stageAt(block([race()]), 4).camera.target[0]).toBeCloseTo(0, 6)
  })

  test('a race runs for as long as it says, stagger included', () => {
    expect(stage3dLength(block([race({ seconds: 4, stagger: 0.5 })]))).toBe(4)
    expect(stage3dLength(block([race({ at: 2, seconds: 3 })]))).toBe(5)
  })

  test('a runner nobody placed is named, not ignored', () => {
    const b = block([
      race({
        runners: [
          { actor: 'pg', to: 1 },
          { actor: 'ghost', to: 2 },
        ],
      }),
    ])
    expect(stageProblems(b)).toEqual(['no actor called "ghost"'])
  })

  test('the same frame whenever it is asked for', () => {
    // The whole contract: actions are sugar, and sugar cannot carry state.
    const b = block([race({ stagger: 0.3, bank: 9, follow: true })])
    const forwards = [0.5, 1.5, 2.5, 3.5].map((t) => at(b, t, 'pg').position[0])
    const backwards = [3.5, 2.5, 1.5, 0.5].map((t) => at(b, t, 'pg').position[0]).reverse()
    expect(forwards).toEqual(backwards)
  })

  test('it expands into plain actions, and only into plain actions', () => {
    const actions = raceActions(block([race()]).races[0]!, block([race()]).actors)
    expect(actions.every((a) => typeof a.at === 'number' && a.actor.length > 0)).toBe(true)
    // Nothing it writes is a kind of action an author could not have written.
    for (const a of actions)
      expect(
        Object.keys(a).every((k) =>
          ['at', 'actor', 'seconds', 'ease', 'move', 'roll', 'tilt', 'target', 'face'].includes(k),
        ),
      ).toBe(true)
  })

  test('a race on another axis runs on that axis', () => {
    const b = block([
      race({
        axis: 'z',
        runners: [
          { actor: 'pg', to: 5 },
          { actor: 'my', to: 2 },
        ],
      }),
    ])
    const end = stageAt(b, 4)
    expect(end.actors.get('pg')!.position[2]).toBeCloseTo(5, 6)
    expect(end.actors.get('pg')!.position[0]).toBeCloseTo(-6, 6)
  })

  test('a start line can be given, so a field lines up before it goes', () => {
    const b = block([
      race({
        runners: [
          { actor: 'pg', to: 8, from: 0 },
          { actor: 'my', to: 3, from: 0 },
        ],
      }),
    ])
    expect(at(b, 0, 'pg').position[0]).toBeCloseTo(0, 6)
    expect(at(b, 4, 'pg').position[0]).toBeCloseTo(8, 6)
  })
})
