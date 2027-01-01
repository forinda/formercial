// Proving the contract the whole render pipeline rests on: a frame is a function
// of `t` and nothing else.
//
// Nothing enforces that. A block that latches a measurement, reads a sibling's
// current style, or adds to a position instead of working it out still draws
// correctly when the frames come in order — which they do in the preview, and in
// a single-pass render. It goes wrong where it is hardest to see: a segmented
// render (#89) starting mid-scene, a seek in the editor, a different machine.
//
// So the check is to draw the same moments in a shuffled order and then in order,
// and compare what each moment looked like.
import type { Block, Format, Theme } from '@/core/project/project'
import { type BlockCtx, type BlockDef, blockDef } from './blocks'

export type PurityReport = {
  /** The moments whose drawing depended on what came before. */
  impure: { t: number; shuffled: string; ordered: string }[]
}

/**
 * The element as it would be drawn, with attributes in a settled order.
 *
 * innerHTML serialises attributes in the order they were set, so a block that
 * sets the same two attributes in a different order at different times looks
 * impure when the picture is identical. What matters is which attributes an
 * element ends up with, not when each was written.
 */
function shape(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? ''
  if (node.nodeType !== 1) return ''
  const el = node as Element
  const attrs = [...el.attributes]
    .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
    .sort()
    .join(' ')
  const kids = [...el.childNodes].map(shape).join('')
  return `<${el.tagName.toLowerCase()}${attrs ? ` ${attrs}` : ''}>${kids}</${el.tagName.toLowerCase()}>`
}

/** The same numbers every run: a flaky purity test would be worse than none. */
function shuffled(ts: number[]): number[] {
  const out = [...ts]
  let seed = 7
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    const j = seed % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function context(over: Partial<BlockCtx>, theme: Theme): BlockCtx {
  return {
    theme,
    format: '16:9' as Format,
    width: 1920,
    height: 1080,
    fileUrl: (p) => `/media/${p}`,
    scene: 'purity',
    // Nothing is really loaded: a block that waits for a picture still has to
    // draw the same frame for the same `t` whether or not it arrived.
    load: () => {},
    wait: () => {},
    onDestroy: () => {},
    ...over,
  }
}

/**
 * Draws `block` at each of `moments`, once in a shuffled order and once in order,
 * and reports any moment that came out differently. The DOM is the whole of what
 * a block produces, so comparing it compares the frame.
 */
export function checkPurity(
  block: Block,
  theme: Theme,
  moments: number[] = [0, 0.25, 0.5, 1, 1.5, 2, 3, 5],
  ctx: Partial<BlockCtx> = {},
): PurityReport {
  const def = blockDef(block.type)
  if (!def) throw new Error(`no block registered for "${block.type}"`)

  const draw = (order: number[]): Map<number, string> => {
    const root = document.createElement('div')
    document.body.append(root)
    const paint = (def.mount as (r: HTMLElement, b: Block, c: BlockCtx) => (l: number) => void)(
      root,
      block,
      context(ctx, theme),
    )
    const seen = new Map<number, string>()
    for (const t of order) {
      paint(t)
      seen.set(t, [...root.childNodes].map(shape).join(''))
    }
    root.remove()
    return seen
  }

  const out = draw(shuffled(moments))
  const ordered = draw([...moments].sort((a, b) => a - b))
  const impure: PurityReport['impure'] = []
  for (const t of moments) {
    const a = out.get(t) ?? ''
    const b = ordered.get(t) ?? ''
    if (a !== b) impure.push({ t, shuffled: a, ordered: b })
  }
  return { impure }
}

/** What went wrong, short enough to read in a test failure. */
export function describeImpurity(type: string, report: PurityReport): string {
  return report.impure
    .map(({ t, shuffled, ordered }) => {
      const at = [...shuffled].findIndex((c, i) => c !== ordered[i])
      const from = Math.max(0, at - 40)
      return `${type} at t=${t} drew differently depending on what came before:\n  shuffled: …${shuffled.slice(from, at + 60)}\n  in order: …${ordered.slice(from, at + 60)}`
    })
    .join('\n\n')
}

export type { BlockDef }
