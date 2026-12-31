// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { parseProject, starterProject, type Block, type Format } from '@/core/project/project'
import { blockDef, PANES, sideBySide } from './blocks'

const block = (b: object): Block => {
  const p = parseProject({
    ...starterProject('Split'),
    scenes: [{ id: 's1', kind: 'blocks', caption: 'x', blocks: [b] }],
  })
  const scene = p.scenes[0]!
  if (scene.kind !== 'blocks') throw new Error('blocks')
  return scene.blocks[0]!
}

const editor = (files: { name: string; source: string }[], split = true) =>
  block({
    type: 'editor',
    file: 'main.py',
    lang: 'py',
    source: 'print("hello")\nprint("again")',
    rows: 6,
    files,
    split,
  })

const draw = (b: Block, format: Format, at = 0.1) => {
  const root = document.createElement('div')
  const paint = blockDef(b.type)!.mount(
    root,
    b as never,
    {
      format,
      fileUrl: (p: string) => p,
      theme: {} as never,
    } as never,
  )
  paint(at)
  return { root, paint }
}

describe('when files go side by side', () => {
  test('two or three files in a wide frame', () => {
    expect(sideBySide(true, '16:9', 2)).toBe(true)
    expect(sideBySide(true, '16:9', PANES)).toBe(true)
  })

  test('never one file: a lone pane is just the editor', () => {
    expect(sideBySide(true, '16:9', 1)).toBe(false)
  })

  test('only in a 16:9 frame, the one wide enough for two columns of code', () => {
    // A square frame cuts each column to about five hundred pixels, which is
    // a line of code shrunk past reading. The same fallback cards makes.
    expect(sideBySide(true, '9:16', 2)).toBe(false)
    expect(sideBySide(true, '1:1', 2)).toBe(false)
  })

  test('never past three, which is a wall of text in any frame', () => {
    expect(sideBySide(true, '16:9', PANES + 1)).toBe(false)
  })

  test('and never when the author said no', () => {
    expect(sideBySide(false, '16:9', 2)).toBe(false)
  })
})

describe('an editor with other files beside it', () => {
  const other = [{ name: 'helper.py', source: 'def help():\n    return 1' }]

  test('draws a pane per file, each with its name over it', () => {
    const { root } = draw(editor(other), '16:9')
    const sides = root.querySelectorAll('.ed-side')
    expect(sides).toHaveLength(2)
    expect([...root.querySelectorAll('.ed-tab')].map((t) => t.textContent)).toEqual([
      'main.py',
      'helper.py',
    ])
  })

  test('the file being typed is first, and the ones beside it are dimmed', () => {
    const { root } = draw(editor(other), '16:9')
    const sides = [...root.querySelectorAll('.ed-side')]
    expect(sides[0]!.classList.contains('off')).toBe(false)
    expect(sides[1]!.classList.contains('off')).toBe(true)
  })

  test('the files beside it are already written, not typed in', () => {
    // They are context: what the typed file is being explained against.
    const { root } = draw(editor(other), '16:9')
    const panes = [...root.querySelectorAll('.ed-side .ed-code')]
    expect(panes[1]!.textContent).toContain('return 1')
  })

  test('a tall frame shows the typed file alone, not a tab that never opens', () => {
    // An editor block never switches tabs: a tab for a file it will not show
    // is a promise the scene does not keep. The split is what shows them.
    const { root } = draw(editor(other), '9:16')
    expect(root.querySelectorAll('.ed-side')).toHaveLength(0)
    expect([...root.querySelectorAll('.ed-tab')].map((t) => t.textContent)).toEqual(['main.py'])
  })

  test('and an editor with no other files is what it always was', () => {
    const { root } = draw(editor([]), '16:9')
    expect(root.querySelectorAll('.ed-panes')).toHaveLength(0)
    expect(root.querySelectorAll('.editor')).toHaveLength(1)
  })
})

describe('a run block with its files beside each other', () => {
  const twoFiles = (split = true) =>
    block({
      type: 'run',
      file: 'main.c',
      lang: 'c',
      source: 'int main() {\n  return add(1, 2);\n}',
      files: [{ name: 'add.c', source: 'int add(int a, int b) {\n  return a + b;\n}' }],
      rows: 6,
      split,
      steps: [
        { at: 0, seconds: 1, line: 2, push: 'main' },
        { at: 1, seconds: 1, file: 'add.c', line: 2, push: 'add' },
      ],
    })

  test('both files are on screen at once, and the running one is not dimmed', () => {
    const { root, paint } = draw(twoFiles(), '16:9', 0.5)
    const sides = [...root.querySelectorAll('.run-code .ed-side')]
    expect(sides).toHaveLength(2)
    // Each pane holds its own file, not a copy of the one it was sized on.
    expect(sides[0]!.querySelector('.ed-code')!.textContent).toContain('int main')
    expect(sides[1]!.querySelector('.ed-code')!.textContent).toContain('int add')
    expect(sides[0]!.classList.contains('off')).toBe(false)
    expect(sides[1]!.classList.contains('off')).toBe(true)
    // And the mark of which line is running moves to the other pane with it.
    paint(1.5)
    expect(sides[0]!.classList.contains('off')).toBe(true)
    expect(sides[1]!.classList.contains('off')).toBe(false)
    expect((sides[0]!.querySelector('.ed-current') as HTMLElement).hidden).toBe(true)
    expect((sides[1]!.querySelector('.ed-current') as HTMLElement).hidden).toBe(false)
  })

  test('a pane nobody is running does not scroll under the viewer', () => {
    const { root, paint } = draw(twoFiles(), '16:9', 1.5)
    const idle = root.querySelector('.run-code .ed-side .ed-scroller') as HTMLElement
    expect(idle.style.transform).toBe('translateY(calc(0 * var(--ed-line)))')
  })

  test('in a tall frame it is the tab strip it has always been', () => {
    const { root, paint } = draw(twoFiles(), '9:16', 1.5)
    expect(root.querySelectorAll('.run-code .ed-side')).toHaveLength(0)
    expect(root.querySelectorAll('.run-code .ed-tab')).toHaveLength(2)
  })
})
