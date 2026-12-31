// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { BLOCKS, blockCss } from './blocks'
import { SCENE_CSS } from './styles'

const sheet = () => `${SCENE_CSS}\n${blockCss()}`
const rules = (css: string) =>
  css
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('/*'))

describe('a block carrying its own CSS', () => {
  test('every rule it declares reaches the sheet', () => {
    const inSheet = rules(sheet())
    for (const [type, def] of Object.entries(BLOCKS)) {
      if (!def.css) continue
      for (const rule of rules(def.css)) expect(inSheet, `${type}: ${rule}`).toContain(rule)
    }
  })

  test('no rule is in the sheet twice', () => {
    // A rule left behind in SCENE_CSS as well as moved onto its block would
    // usually still look right, and would quietly double every future edit to it.
    const all = rules(sheet())
    expect(all.filter((r, i) => all.indexOf(r) !== i)).toEqual([])
  })

  test('rules that belong to no one block stay shared', () => {
    // `.code, .term, .tree` is one rule for three blocks, and a `run` styles the
    // blocks nested inside it. Giving either to a single block would be a lie
    // about ownership, so they stay in SCENE_CSS on purpose.
    for (const shared of ['.code, .term, .tree', '.run .array', '.run .stk-pile', '.stack']) {
      expect(SCENE_CSS, shared).toContain(`${shared} {`)
      for (const def of Object.values(BLOCKS)) expect(def.css ?? '', shared).not.toContain(shared)
    }
  })
})
