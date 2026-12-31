// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { blockCss, blockDefs } from './blocks'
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
    for (const def of blockDefs()) {
      const type = def.type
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
      for (const def of blockDefs()) expect(def.css ?? '', shared).not.toContain(shared)
    }
  })
})

describe('a block saying how it looks in one shape of frame', () => {
  test('its plain rules reach the sheet wrapped in the host selector', () => {
    const inSheet = rules(sheet())
    for (const def of blockDefs()) {
      const type = def.type
      for (const [format, css] of Object.entries(def.formats ?? {})) {
        for (const rule of rules(css)) {
          const brace = rule.indexOf('{')
          const wrapped = rule
            .slice(0, brace)
            .split(',')
            .map((sel) => `:host([data-format="${format}"]) ${sel.trim()}`)
            .join(', ')
          expect(inSheet, `${type} ${format}: ${rule}`).toContain(`${wrapped} ${rule.slice(brace)}`)
        }
      }
    }
  })

  test('no block writes the host selector itself', () => {
    // The point of `formats` is that a block does not repeat it on every rule.
    // One written by hand would come out doubled, and still look plausible.
    for (const def of blockDefs()) {
      const type = def.type
      for (const css of Object.values(def.formats ?? {})) expect(css, type).not.toContain(':host')
      expect(def.css ?? '', type).not.toContain('data-format')
    }
  })
})
