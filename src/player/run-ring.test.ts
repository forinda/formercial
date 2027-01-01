// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from 'vitest'
import { DEFAULT_THEME, parseProject, type Block } from '@/core/project/project'
import { presets } from '@/presets'
import { blockDef } from './blocks'
import { checkPurity, describeImpurity } from './purity'

/**
 * happy-dom has no layout engine, so the ring measures nothing and stays hidden —
 * which would let the purity check on `run` pass without the ring ever being
 * drawn. These give it a layout to measure, so the geometry is real.
 */
function installLayout(): () => void {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
  const computed = globalThis.getComputedStyle
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('arr-probe') ? 100 : 0
    },
  })
  globalThis.getComputedStyle = ((el: Element) => ({
    ...computed(el),
    lineHeight: '20px',
  })) as typeof getComputedStyle
  return () => {
    if (width) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', width)
    globalThis.getComputedStyle = computed
  }
}

function withLayout<T>(body: () => T): T {
  const restore = installLayout()
  try {
    return body()
  } finally {
    restore()
  }
}

const ctx = () =>
  ({
    theme: DEFAULT_THEME,
    format: '16:9',
    width: 1920,
    height: 1080,
    fileUrl: (p: string) => p,
    scene: 'test',
    load: () => {},
    wait: () => {},
    onDestroy: () => {},
  }) as Parameters<NonNullable<ReturnType<typeof blockDef>>['mount']>[2]

const runBlock = (): Block => {
  for (const preset of presets())
    for (const scene of parseProject(preset.project).scenes)
      if (scene.kind === 'blocks')
        for (const block of scene.blocks) if (block.type === 'run') return block
  throw new Error('no run block in any preset')
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the ring over running code (#209)', () => {
  test('it is drawn, so the purity check is not passing on an empty element', () => {
    withLayout(() => {
      const root = document.createElement('div')
      document.body.append(root)
      const block = runBlock()
      const paint = blockDef('run')!.mount(root, block, ctx())
      // A column is 10px wide (probe of ten characters at 100px) and a row 20px,
      // so the geometry is a whole number of columns and one row high.
      let drawn = ''
      for (const t of [0, 0.5, 1, 1.5, 2, 3, 5]) {
        paint(t)
        const ring = root.querySelector('.run-ring')
        const w = Number(ring?.getAttribute('width'))
        if (w > 0) drawn = `${w}x${ring?.getAttribute('height')}`
        expect(ring?.getAttribute('height')).not.toBe('NaN')
        expect(ring?.getAttribute('viewBox') ?? '').not.toContain('NaN')
      }
      expect(drawn, 'the ring never got a size, so nothing was being checked').toMatch(
        /^[1-9]\d*x20$/,
      )
    })
  })

  test('the same moment draws the same ring whatever came before it', () => {
    withLayout(() => {
      const report = checkPurity(runBlock(), DEFAULT_THEME)
      expect(report.impure.length, describeImpurity('run', report)).toBe(0)
    })
  })

  test('a measurement taken before there is a layout is not kept', () => {
    // The grid is measured once and reused. If the first look happens before the
    // text is laid out or its font has loaded, the numbers are 0 and NaN —
    // cached, they would leave the ring wrong for the whole scene and write NaN
    // into the DOM. It stays hidden instead and measures again later.
    const root = document.createElement('div')
    document.body.append(root)
    const paint = blockDef('run')!.mount(root, runBlock(), ctx())
    const ring = () => root.querySelector('.run-ring')
    const moments = [0, 0.5, 1, 1.5, 2, 3, 5]

    const sizes = moments.map((t) => {
      paint(t)
      expect(ring()?.getAttribute('height')).not.toBe('NaN')
      expect(ring()?.getAttribute('viewBox') ?? '').not.toContain('NaN')
      return Number(ring()?.getAttribute('width'))
    })
    expect(sizes.every((w) => w === 0)).toBe(true)

    // Same block, same moments, now with something to measure: the early zero
    // was not kept, so the ring comes out at a real size.
    const restore = installLayout()
    try {
      const after = moments.map((t) => {
        paint(t)
        return Number(ring()?.getAttribute('width'))
      })
      expect(
        after.some((w) => w > 0),
        'the ring never recovered a size',
      ).toBe(true)
    } finally {
      restore()
    }
  })
})
