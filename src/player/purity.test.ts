// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { DEFAULT_THEME, parseProject, type Block } from '@/core/project/project'
import { PRESETS } from '@/presets'
import { blockDefs } from './blocks'
import { checkPurity, describeImpurity } from './purity'
// stage3d actors register their builders here.
import './stage3d/stage'

/**
 * Real blocks, taken from the presets people actually start from, so this tests
 * the blocks as written rather than a stripped-down version of them.
 */
function samples(): Map<string, Block> {
  const found = new Map<string, Block>()
  for (const preset of PRESETS) {
    const project = parseProject(preset.project)
    for (const scene of project.scenes) {
      if (scene.kind !== 'blocks') continue
      for (const block of scene.blocks) if (!found.has(block.type)) found.set(block.type, block)
    }
  }
  return found
}

/** The three the presets do not reach. */
const EXTRA: Record<string, unknown> = {
  icon: { type: 'icon', size: 8, items: [{ path: 'media/a.svg', label: 'Go' }] },
  gif: { type: 'gif', path: 'media/a.gif', frames: 4, fps: 8 },
  stage3d: {
    type: 'stage3d',
    actors: [{ kind: 'box', id: 'b', size: [1, 1, 1] }],
    timeline: [],
  },
}

describe('a frame is a function of t and nothing else', () => {
  const found = samples()

  test('every block type is covered', () => {
    const types = blockDefs().map((d) => d.type)
    const missing = types.filter((t) => !found.has(t) && !(t in EXTRA))
    expect(missing).toEqual([])
  })

  /**
   * Blocks known to break the rule, with the issue that says why. Listed rather
   * than skipped so that fixing one fails here too, and the list has to shrink
   * deliberately — a skipped test would just go quiet.
   */
  const KNOWN = new Set(['run']) // #209: the ring is positioned from live layout

  for (const def of blockDefs()) {
    const known = KNOWN.has(def.type)
    test(`${def.type} draws the same moment the same way${known ? ' (known to not)' : ''}`, () => {
      const block = (found.get(def.type) ?? EXTRA[def.type]) as Block
      const report = checkPurity(block, DEFAULT_THEME)
      if (known) {
        expect(
          report.impure.length,
          `${def.type} is listed as impure but draws the same every time now — take it out of KNOWN`,
        ).toBeGreaterThan(0)
        return
      }
      expect(report.impure.length, describeImpurity(def.type, report)).toBe(0)
    })
  }
})
