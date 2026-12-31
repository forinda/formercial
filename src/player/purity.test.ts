// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { DEFAULT_THEME, parseProject, type Block } from '@/core/project/project'
import { presets } from '@/presets'
import { blockDefs } from './blocks'
import { checkPurity, describeImpurity } from './purity'

/**
 * Real blocks, taken from the presets people actually start from, so this tests
 * the blocks as written rather than a stripped-down version of them.
 */
function samples(): Map<string, Block> {
  const found = new Map<string, Block>()
  for (const preset of presets()) {
    const project = parseProject(preset.project)
    for (const scene of project.scenes) {
      if (scene.kind !== 'blocks') continue
      for (const block of scene.blocks) if (!found.has(block.type)) found.set(block.type, block)
    }
  }
  return found
}

/** The ones the presets do not reach. */
const EXTRA: Record<string, unknown> = {
  icon: { type: 'icon', size: 8, items: [{ path: 'media/a.svg', label: 'Go' }] },
  gif: { type: 'gif', path: 'media/a.gif', frames: 4, fps: 8 },
  // The stand-in, with no plugin to swap in: what a project naming a plugin it
  // does not carry actually draws.
  plugin: { type: 'plugin', use: 'myorg/gauge', props: {} },
}

/**
 * stage3d needs a WebGL context to mount at all, and there is none here — CI has
 * no GPU, and happy-dom has no canvas to give three.js either.
 *
 * Checking it would have proved little even where it mounts: this harness
 * compares the DOM, and everything stage3d draws is inside a canvas the DOM
 * cannot see into. #157 asks for a pixel comparison as well, and that is what
 * would actually cover this block — until then, saying so is better than a test
 * that passes because it is looking at an empty element.
 */
const NO_DOM = new Set(['stage3d'])

describe('a frame is a function of t and nothing else', () => {
  const found = samples()

  test('every block type is covered', () => {
    const types = blockDefs().map((d) => d.type)
    const missing = types.filter((t) => !found.has(t) && !(t in EXTRA) && !NO_DOM.has(t))
    expect(missing).toEqual([])
  })

  /**
   * Blocks known to break the rule, with the issue that says why. Listed rather
   * than skipped so that fixing one fails here too, and the list has to shrink
   * deliberately — a skipped test would just go quiet.
   */
  const KNOWN = new Set<string>()

  for (const def of blockDefs().filter((d) => !NO_DOM.has(d.type))) {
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
