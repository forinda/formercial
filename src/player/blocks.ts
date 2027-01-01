// The built-in blocks. Each one builds its DOM once and returns a draw(local)
// that sets everything from the scene's local time, so the same time always
// draws the same frame.
import { clamp, EASES, type Ease } from './ease'
import type { z } from 'zod'
import { checkApi, checkPluginId } from '@/core/plugin-id'
import { registerBlockSchema } from '@/core/project/project'
import type { Block, Format, Theme } from '@/core/project/project'
import { doodleArt } from '@/core/project/doodle-layout'
import { esc, highlight, terminal } from './highlight'
import { stage3dLength } from './stage3d/timeline'

export type BlockCtx = {
  theme: Theme
  format: Format
  width: number
  height: number
  fileUrl(path: string): string
  /**
   * The id of the scene this block is in.
   *
   * A block that reads something baked beside the project needs to name the
   * file, and the scene is the only name it and the thing that wrote it can
   * both be sure of: the list a block is mounted from has already had the
   * blocks for other shapes filtered out, so its index here is not its index
   * in the project.
   */
  scene: string
  /** Hold the first frame until this image is ready; a missing one fails the render. */
  load(path: string, img: HTMLImageElement): void
  /** Hold the first frame until this work is done; a failure fails the render, under `name`. */
  wait(name: string, work: Promise<void>): void
  onDestroy(fn: () => void): void
}
type Of<T extends Block['type']> = Extract<Block, { type: T }>
export interface BlockDef<B extends Block> {
  /** The `type` a scene writes to ask for this block. Also its key in the registry. */
  type: B['type']
  needs(b: B): number
  mount(root: HTMLElement, b: B, ctx: BlockCtx): (local: number) => void
  /**
   * The shape a scene writes to ask for this block. The nineteen built-in ones
   * are already in the schema's own list, so only a registered block needs it —
   * without it nothing can name the block, whatever the player can draw.
   */
  schema?: z.ZodObject
  /** Rules for one shape of frame, written plainly: the composer adds the host
   * selector, so a block says how it looks in 9:16 without repeating it per rule. */
  formats?: Partial<Record<Format, string>>
  /**
   * This block's own rules, added after the scene's shared ones. Rules that
   * really are shared — `.code, .term, .tree`, or the ones a `run` applies to the
   * blocks nested inside it — stay in SCENE_CSS, because they belong to no single
   * block and moving them would be a lie about who owns them.
   */
  css?: string
  /** Fills the whole scene behind the other blocks, instead of taking a place in the stack. */
  bleed?: true
  /**
   * This block reveals its own contents, so the player must not reveal the
   * wrapper around them as well.
   *
   * Both do the same two things, and they compound: CSS opacity multiplies
   * down the tree and transforms add, so a child revealed with the same
   * `since` as its wrapper faded as eased² and lifted 2.4u while a plain
   * headline beside it lifted 1.2u. On a staggered block that is the first
   * item every time, which is why the stagger looked like it disagreed with
   * itself.
   *
   * Named for what it means rather than for staggering: `gif` reveals one
   * child and no stagger, and had exactly the same double reveal.
   */
  revealsOwn?: true
}

/**
 * One block, declared as a single object. Today that is what it draws and how
 * long it needs; its CSS, per-format overrides and editor fields follow, each in
 * its own step, until a block type is one unit instead of a row in four tables.
 */
export const defineBlock = <T extends Block['type']>(spec: BlockDef<Of<T>> & { type: T }) =>
  spec as BlockDef<Of<T>>

const REVEAL = 0.4
export const DEFAULT_CPS = 34

/** Round for the DOM: enough places to be smooth, few enough to stay readable. */
const dp = (x: number, places = 3) => Math.round(x * 10 ** places) / 10 ** places

/**
 * Fade and lift in over REVEAL seconds from `at`.
 *
 * `curve` eases the lift only. The fade stays cubic-out whatever it is, because
 * `back` and `spring` leave 0..1 in the middle and an opacity above 1 is not a
 * value: the overshoot belongs to the movement, which is what a settle is.
 */
export function reveal(el: HTMLElement, since: number, curve: Ease = 'out') {
  const r = clamp(since / REVEAL)
  const fade = EASES.out(r)
  const move = EASES[curve](r)
  el.style.opacity = String(dp(fade))
  el.style.transform = r >= 1 ? '' : `translateY(calc(${dp(1 - move)} * 1.2 * var(--u)))`
}

/**
 * Fade and drop away over REVEAL seconds from `out`, mirroring `reveal`.
 *
 * `stamp.until` was the only exit on the whole schema, and it was a one-frame
 * `visibility: hidden` pop: content arrived gracefully and then vanished.
 *
 * Before `out` this does nothing, so whatever drew the block last stands. It
 * writes the wrapper, which `reveal` also writes, and wins because it runs
 * after it — by the time anything is leaving, the reveal is long since at rest
 * and clearing the transform anyway.
 *
 * `drop` is off for a full-bleed block. Its wrapper holds a canvas positioned
 * against the frame, and any transform on the wrapper makes the wrapper that
 * canvas's containing block instead — a wrapper with no height of its own, so
 * the canvas collapses and the 3D picture disappears on the exit's first frame
 * rather than fading with it.
 */
export function exit(el: HTMLElement, since: number, drop = true) {
  if (since <= 0) return
  const gone = EASES.in(clamp(since / REVEAL))
  el.style.opacity = String(dp(1 - gone))
  if (drop) el.style.transform = `translateY(calc(${dp(gone)} * 1.2 * var(--u)))`
}

/**
 * A slow, endless sway, so a block that has finished arriving is still alive.
 *
 * Eight block types had no motion at all past their entry fade, which in a
 * typical lesson scene is the whole frame: the renderer emitted a byte-identical
 * picture for seconds at a time and the result read as slides. This is a pure
 * function of the scene's own time like everything else here, so frames can
 * still be drawn in any order, which the segmented renderer depends on.
 *
 * It writes to an element that `reveal` never touches — the inner element where
 * the wrapper is revealed, the wrapper where the children are — because both
 * set `transform` and the last writer would win.
 */
export function drift(el: HTMLElement, since: number, amp: number, period: number) {
  const y = amp * Math.sin((2 * Math.PI * Math.max(0, since)) / period)
  el.style.transform = `translateY(calc(${dp(y, 4)} * var(--u)))`
}

/** The same idea as a scale: a held thing still breathing rather than frozen. */
export function breathe(el: HTMLElement, since: number, amp: number, period: number) {
  const k = 1 + amp * Math.sin((2 * Math.PI * Math.max(0, since)) / period)
  el.style.transform = `scale(${dp(k, 4)})`
}

/**
 * Shrink an element's font until its content fits its width; once, when first visible.
 * `into` takes the size instead, when the element's frame (tabs, status bar) should shrink with it.
 */
export function fitOnce(el: HTMLElement, into = el): (() => void) & { done: boolean } {
  let done = false
  const fit = () => {
    // Measure with the real fonts: a fallback font would size it wrong for good.
    if (done || !el.clientWidth || document.fonts?.status === 'loading') return
    done = true
    let size = parseFloat(getComputedStyle(into).fontSize)
    // Enough steps to reach about 14% of the size, so no line stays clipped.
    for (let i = 0; i < 32 && el.scrollWidth > el.clientWidth + 1; i++) {
      size *= 0.94
      into.style.fontSize = `${size}px`
    }
  }
  return Object.defineProperty(fit, 'done', { get: () => done }) as typeof fit & { done: boolean }
}

const el = (tag: string, cls: string, html = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.innerHTML = html
  return e
}

function typer(
  label: string | undefined,
  source: string,
  cps: number,
  paint: (s: string) => string,
  cls: string,
) {
  return (root: HTMLElement, at: number) => {
    const box = el('pre', cls)
    if (label) box.append(el('span', 'label', esc(label)))
    const typed = el('span', 'typed')
    const caret = el('span', 'caret')
    box.append(typed, caret)
    root.append(box)
    const fit = fitOnce(box)
    let shown = -1
    return (local: number) => {
      // Measure with the whole text in place, so the font fits the longest line.
      if (!fit.done) {
        typed.innerHTML = paint(source)
        fit()
        shown = -1
      }
      const n = Math.max(0, Math.min(source.length, Math.floor((local - at) * cps)))
      if (n !== shown) {
        typed.innerHTML = paint(source.slice(0, n))
        shown = n
      }
      caret.hidden = n >= source.length || local < at
    }
  }
}

const typing = (b: { at?: number; source: string; cps?: number }) =>
  (b.at ?? 0) + b.source.length / (b.cps ?? DEFAULT_CPS)

type ArrayBlock = Of<'array'>

/** How much to scale text measured at `widest` so it fits a cell's inner width, with a margin. Never grows. */
export function arrayTextScale(inner: number, widest: number) {
  if (!(widest > 0) || !(inner > 0)) return 1
  return Math.round(Math.min(1, (inner * 0.9) / widest) * 1000) / 1000
}

/** When each step of an array block starts and ends: in order, unless one says otherwise. */
export function arrayTimes(b: ArrayBlock): { start: number; end: number }[] {
  let clock = b.at ?? 0
  return b.steps.map((step) => {
    const start = step.at ?? clock
    clock = start + step.seconds
    return { start, end: clock }
  })
}

/**
 * Where everything in an array block is at a time: a pure function of it, so
 * any frame can be drawn first. `x` is a slot, which may be between two; `y` is
 * how far above the row, in the row's heights, and negative is below.
 */
export function arrayView(b: ArrayBlock, time: number) {
  const items = b.values.map((value, i) => ({
    value,
    x: i,
    y: 0,
    done: false,
    active: false,
    dim: false,
  }))
  const slots: (number | null)[] = items.map((_, i) => i)
  const times = arrayTimes(b)
  let held: number | null = null
  let compares = 0
  let note = ''
  b.steps.forEach((step, n) => {
    const { start, end } = times[n]
    if (time < start) return
    const p = end > start ? clamp((time - start) / (end - start)) : 1
    const eased = EASES.inout(p)
    const arc = Math.sin(Math.PI * p)
    const moving = p < 1
    const at = (slot: number) => slots[slot] ?? null
    // Past the row is nothing, however far a step asks to go.
    const last = Math.min(step.b ?? step.a, slots.length - 1)
    const a = at(step.a)
    const c = step.b === undefined ? null : at(step.b)
    if (step.note) note = step.note
    switch (step.do) {
      case 'compare':
        compares++
        for (const i of [a, c]) if (i !== null && moving) items[i].active = true
        break
      case 'swap':
        if (a === null || c === null) break
        items[a].x = step.a + (step.b! - step.a) * eased
        items[c].x = step.b! + (step.a - step.b!) * eased
        items[a].y = arc
        items[c].y = -arc
        items[a].active = items[c].active = moving
        if (!moving) {
          slots[step.a] = c
          slots[step.b!] = a
        }
        break
      case 'lift':
        if (a === null) break
        items[a].y = eased
        items[a].active = true
        if (!moving) {
          held = a
          slots[step.a] = null
        }
        break
      case 'shift':
        if (a === null || step.b === undefined || step.b >= slots.length || slots[step.b] !== null)
          break
        items[a].x = step.a + (step.b - step.a) * eased
        items[a].active = moving
        if (!moving) {
          slots[step.b] = a
          slots[step.a] = null
        }
        break
      case 'drop':
        if (held === null || step.a >= slots.length || slots[step.a] !== null) break
        items[held].x = items[held].x + (step.a - items[held].x) * eased
        items[held].y = 1 - eased
        items[held].active = moving
        if (!moving) {
          slots[step.a] = held
          held = null
        }
        break
      case 'dim':
        for (let s = step.a; s <= last; s++) {
          const i = at(s)
          if (i !== null) items[i].dim = true
        }
        break
      case 'mark':
        for (let s = step.a; s <= last; s++) {
          const i = at(s)
          if (i !== null) items[i].done = true
        }
        break
    }
  })
  const round = (n: number) => Math.round(n * 1000) / 1000
  return { items: items.map((it) => ({ ...it, x: round(it.x), y: round(it.y) })), compares, note }
}

type StackBlock = Of<'stack'>

function stepTimes(b: { at?: number; steps: { at?: number; seconds: number }[] }) {
  let clock = b.at ?? 0
  return b.steps.map((step) => {
    const start = step.at ?? clock
    clock = start + step.seconds
    return { start, end: clock }
  })
}

/** The call stack at a time, bottom frame first: a pure function of it. */
export function stackView(b: StackBlock, time: number) {
  const frames: {
    name: string
    vars: Record<string, string | number>
    changed: string
    opacity: number
  }[] = []
  let note = ''
  const times = stepTimes(b)
  b.steps.forEach((step, n) => {
    const { start, end } = times[n]
    if (time < start) return
    const p = end > start ? clamp((time - start) / (end - start)) : 1
    if (step.note) note = step.note
    for (const f of frames) f.changed = ''
    if (step.do === 'push') {
      frames.push({ name: step.name ?? '', vars: { ...step.vars }, changed: '', opacity: p })
    } else if (step.do === 'pop') {
      const top = frames[frames.length - 1]
      if (!top) return
      if (p < 1) top.opacity = 1 - p
      else frames.pop()
    } else if (step.do === 'set' && step.name) {
      const f = frames[frames.length - 1 - step.frame]
      if (f) {
        f.vars[step.name] = step.value ?? ''
        if (p < 1) f.changed = step.name
      }
    }
  })
  return { frames, note }
}

/**
 * How long the code view takes to move a row.
 *
 * It was 0.22 s, which at 30 fps moved a three-row jump about 15 px a frame:
 * consecutive frames shared almost no text and the eye read it as a tear rather
 * than a scroll — the single most-watched motion in a tutorial video.
 *
 * Length is only half of it. The scroll eased on cubic-out, whose steepest point
 * is its first frame, so the jump began at full speed. `inout` starts from rest
 * and peaks at half that gradient in the middle, which with the longer window
 * takes the fastest frame of a scroll from about 13.6 rows a second to 3.9.
 */
const SCROLL_SECONDS = 0.38

/** Scrolling eases from rest and settles, rather than starting at full tilt. */
const scrolled = (x: number) => EASES.inout(clamp(x))

/**
 * How far through its scroll a step is, with the window never outrunning the
 * step itself.
 *
 * A step shorter than SCROLL_SECONDS would otherwise end mid-glide, and the next
 * step starts from where the last one was *aimed*, not where it got to: the view
 * jumped at every step boundary of a quick sequence. Lengthening the window made
 * that visible, so the window gives way to the step.
 */
const scrollAt = (time: number, start: number, end: number) =>
  scrolled(end > start ? (time - start) / Math.min(SCROLL_SECONDS, end - start) : 1)
const LANG_NAMES = {
  ts: 'TypeScript',
  js: 'JavaScript',
  py: 'Python',
  c: 'C',
  java: 'Java',
  sql: 'SQL',
  json: 'JSON',
  plain: 'Plain Text',
}

/** What an editor shows at a time: a pure function of it, so any frame can be drawn first. */
/**
 * Whether the files go side by side or behind a tab strip.
 *
 * Showing one file at a time is asking the viewer to hold the other one in
 * their head; beside each other they can look. But only a 16:9 frame is wide
 * enough: a square one cuts each column to about five hundred pixels, which
 * is a line of code shrunk past reading, and four panes is a wall of text in
 * any frame. Both fall back to the single pane, the way the cards layout
 * already collapses to one column.
 */
export const PANES = 3
export function sideBySide(split: boolean, format: Format, files: number): boolean {
  return split && files > 1 && files <= PANES && format === '16:9'
}

export function editorView(source: string, rows: number, cps: number, since: number) {
  const typed = Math.max(0, Math.min(source.length, Math.floor(since * cps)))
  const starts = [0]
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1)
  const before = source.slice(0, typed)
  const line = before.split('\n').length - 1
  // Each line past the last row moves the view up one row, done by the time the caret reaches it.
  let scroll = 0
  for (let k = rows; k < starts.length; k++) {
    const r = clamp((since - starts[k] / cps + SCROLL_SECONDS) / SCROLL_SECONDS)
    scroll += scrolled(r)
  }
  return {
    typed,
    line,
    col: typed - starts[line],
    scroll: Math.round(scroll * 1000) / 1000,
    lines: starts.length,
  }
}

type RunBlock = Of<'run'>
type Fading = { text: string; opacity: number; going?: boolean }

const ease = (x: number) => EASES.out(clamp(x))

/** Everything a run block shows at a time: a pure function of it, like the other step blocks. */
/** A run block's tabs: the first is its `file` and `source`. */
export const runTabs = (b: RunBlock) => [{ name: b.file, source: b.source }, ...b.files]

export function runView(b: RunBlock, time: number) {
  const tabs = runTabs(b)
  const totals = tabs.map((t) => t.source.split('\n').length)
  let tab = 0
  const frames: { name: string; vars: Record<string, string | number>; opacity: number }[] = []
  const leaving: typeof frames = []
  const output: Fading[] = []
  const boxes: Record<string, Fading[]> = Object.fromEntries(b.boxes.map((x) => [x.id, []]))
  let line = 0
  let scroll = 0
  // Set inside the forEach below, which TypeScript can't follow, hence the casts.
  let focus = null as string[] | null
  let ring = null as { line: number; text: string; p: number } | null
  let changed: string[] = []
  let note = ''
  const target = (n: number) =>
    Math.max(0, Math.min(totals[tab] - b.rows, n - 1 - Math.floor(b.rows / 2)))
  const times = stepTimes(b)
  b.steps.forEach((step, n) => {
    const { start, end } = times[n]
    if (time < start) return
    const p = end > start ? clamp((time - start) / (end - start)) : 1
    // Highlights belong to the step running now; the state they leave stays.
    leaving.length = 0
    changed = []
    ring = null
    for (const id in boxes) boxes[id] = boxes[id].filter((x) => !x.going)
    if (step.pop && frames.length) {
      const top = frames.pop()!
      if (p < 1) leaving.push({ ...top, opacity: 1 - p })
    }
    if (step.push) frames.push({ name: step.push, vars: { ...step.vars }, opacity: p })
    const top = frames[frames.length - 1]
    if (step.set && top) {
      Object.assign(top.vars, step.set)
      changed = Object.keys(step.set)
    }
    if (step.print !== undefined) output.push({ text: step.print, opacity: p })
    if (step.add && boxes[step.add.box])
      boxes[step.add.box].push({ text: step.add.item, opacity: p })
    if (step.take && boxes[step.take.box]) {
      const list = boxes[step.take.box]
      const item = step.take.item
      const i = item === undefined ? 0 : list.findIndex((x) => x.text === item)
      // It fades out during this step and is gone by the next.
      if (list[i]) {
        if (p < 1) list[i] = { ...list[i], opacity: 1 - p, going: true }
        else list.splice(i, 1)
      }
    }
    if (step.focus) focus = step.focus.length ? step.focus : null
    // A new tab starts with no line and at its top; the view doesn't glide from the old one.
    const found = step.file === undefined ? -1 : tabs.findIndex((t) => t.name === step.file)
    if (found >= 0 && found !== tab) {
      tab = found
      line = 0
      scroll = 0
    }
    if (step.line !== undefined) {
      const from = target(line || step.line)
      scroll = from + (target(step.line) - from) * scrollAt(time, start, end)
      line = step.line
    }
    if (step.ring && line) ring = { line, text: step.ring, p }
    if (step.note) note = step.note
  })
  const round = (x: number) => Math.round(x * 1000) / 1000
  return {
    tab,
    line,
    scroll: round(scroll),
    frames: [...frames, ...leaving].map((f) => ({ ...f, opacity: round(f.opacity) })),
    changed,
    output: output.map((o) => ({ ...o, opacity: round(o.opacity) })),
    boxes: Object.fromEntries(
      Object.entries(boxes).map(([id, list]) => [
        id,
        list.map((x) => ({ text: x.text, opacity: round(x.opacity) })),
      ]),
    ),
    focus,
    ring,
    note,
  }
}

type ReviseBlock = Of<'revise'>

/** Lines of `next` that aren't in a longest common run of lines with `prev`: what a step changed. */
export function changedLines(prev: string[], next: string[]): number[] {
  const n = prev.length
  const m = next.length
  // ponytail: O(n*m) table, fine for code that fits on screen.
  const len = Array.from({ length: n + 1 }, () => Array.from({ length: m + 1 }, () => 0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      len[i][j] =
        prev[i] === next[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1])
    }
  }
  const kept = new Set<number>()
  for (let i = 0, j = 0; i < n && j < m;) {
    if (prev[i] === next[j]) {
      kept.add(j)
      i++
      j++
    } else if (len[i + 1][j] >= len[i][j + 1]) i++
    else j++
  }
  return next.flatMap((_, j) => (kept.has(j) ? [] : [j]))
}

// Each step's changed lines depend only on the block, so they're worked out once, not per frame.
const reviseDiffs = new WeakMap<ReviseBlock, { lines: string[][]; changed: number[][] }>()
function diffsOf(b: ReviseBlock) {
  let d = reviseDiffs.get(b)
  if (!d) {
    const lines = b.steps.map((step) => step.source.split('\n'))
    d = { lines, changed: lines.map((l, i) => (i ? changedLines(lines[i - 1], l) : [])) }
    reviseDiffs.set(b, d)
  }
  return d
}

/** What a revise block shows at a time: a pure function of it. */
export function reviseView(b: ReviseBlock, time: number) {
  const times = stepTimes(b)
  let k = 0
  times.forEach((t, i) => {
    if (time >= t.start) k = i
  })
  const { start, end } = times[k]
  const p = time < start ? 0 : end > start ? clamp((time - start) / (end - start)) : 1
  const { lines, changed: diffs } = diffsOf(b)
  const changed = diffs[k]
  let chapter = 0
  const chapterOf = b.steps.map((step) => (chapter = step.chapter ?? chapter))
  const card = b.steps
    .slice(0, k + 1)
    .reduce<ReviseBlock['steps'][number]['card']>((last, step) => step.card ?? last, undefined)
  const fills = b.chapters.map((_, c) => {
    const mine = chapterOf.flatMap((x, i) => (x === c ? [i] : []))
    const done = mine.reduce((sum, i) => sum + (i < k ? 1 : i === k ? p : 0), 0)
    return Math.round((done / Math.max(1, mine.length)) * 1000) / 1000
  })
  // Keep the line that matters in view: the ringed one, else the first changed one.
  const focus = (i: number) => {
    const step = b.steps[i]
    const first = diffs[i][0]
    const line = step.ring?.line ?? (first === undefined ? 1 : first + 1)
    return Math.max(0, Math.min(lines[i].length - b.rows, line - 1 - Math.floor(b.rows / 2)))
  }
  const from = k ? focus(k - 1) : focus(0)
  const scroll = from + (focus(k) - from) * scrollAt(time, start, end)
  const ring = b.steps[k].ring
  return {
    step: k,
    p: Math.round(p * 1000) / 1000,
    changed,
    chapter: chapterOf[k],
    card,
    cardIsNew: !!b.steps[k].card,
    fills,
    scroll: Math.round(scroll * 1000) / 1000,
    ring: ring ? { ...ring, col: lines[k][ring.line - 1].indexOf(ring.text) } : null,
  }
}

/** Frames a run block's stack shows before it counts the rest. */
const RUN_FRAMES = 4

/**
 * A hand-drawn loop around a w by h box: straight-ish top and bottom, round ends
 * of radius h/2, so the ends keep their shape however long the ring is and never
 * cut into the text. The pen runs on past where it started, like a real one.
 */
/**
 * Which frame of a GIF shows `t` seconds in, given each frame's start time and the total length.
 * Looping wraps around; otherwise the last frame holds.
 */
export function gifFrame(starts: number[], total: number, t: number, loop: boolean): number {
  if (!starts.length || t <= 0 || total <= 0) return 0
  const at = loop ? t % total : Math.min(t, total)
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= at) lo = mid
    else hi = mid - 1
  }
  return lo
}

// The parts of WebCodecs' ImageDecoder this uses; TypeScript's DOM types don't include it yet.
type GifDecoderClass = new (init: { data: ArrayBuffer; type: string }) => {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }
  decode(o: { frameIndex: number }): Promise<{ image: VideoFrame }>
  close(): void
}
// Browsers play a GIF frame with almost no delay at 100 ms, so the timing here matches theirs.
const gifDelay = (micros: number | null) => (micros && micros >= 20_000 ? micros / 1e6 : 0.1)

/** A GIF's frames and timing, or null where the browser has no ImageDecoder. */
export function loadGif(url: string) {
  const Decoder = (globalThis as { ImageDecoder?: GifDecoderClass }).ImageDecoder
  return Decoder ? decodeGif(Decoder, url) : Promise.resolve(null)
}

async function decodeGif(Decoder: GifDecoderClass, url: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`can't load ${url}`)
  const decoder = new Decoder({ data: await res.arrayBuffer(), type: 'image/gif' })
  try {
    await decoder.tracks.ready
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0
    if (!count) throw new Error(`no frames in ${url}`)
    const frames: ImageBitmap[] = []
    const starts: number[] = []
    let total = 0
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      starts.push(total)
      total += gifDelay(image.duration)
      frames.push(await createImageBitmap(image))
      image.close()
    }
    return { frames, starts, total }
  } finally {
    decoder.close()
  }
}

/**
 * A GIF as an element and a draw(t) that shows its frame `t` seconds in. Frames are decoded
 * up front and picked by scene time, so a render never depends on the clock.
 */
export function gifView(path: string, ctx: BlockCtx, o: { loop: boolean; speed?: number }) {
  const speed = o.speed ?? 1
  const Decoder = (globalThis as { ImageDecoder?: GifDecoderClass }).ImageDecoder
  if (!Decoder) {
    // ponytail: without ImageDecoder (some browsers' previews) the GIF plays on its own clock.
    const img = document.createElement('img')
    img.alt = ''
    img.src = ctx.fileUrl(path)
    ctx.load(path, img)
    return { view: img as HTMLElement, draw: (_t: number) => {} }
  }
  const canvas = document.createElement('canvas')
  let paint = (_t: number) => {}
  ctx.wait(
    path,
    decodeGif(Decoder, ctx.fileUrl(path)).then(({ frames, starts, total }) => {
      canvas.width = frames[0].width
      canvas.height = frames[0].height
      const g = canvas.getContext('2d')
      let shown = -1
      paint = (t) => {
        const i = gifFrame(starts, total, t * speed, o.loop)
        if (i === shown || !g) return
        shown = i
        g.clearRect(0, 0, canvas.width, canvas.height)
        g.drawImage(frames[i], 0, 0)
      }
      ctx.onDestroy(() => frames.forEach((f) => f.close()))
    }),
  )
  return { view: canvas as HTMLElement, draw: (t: number) => paint(t) }
}

export function ringPath(w: number, h: number) {
  const r = Math.min(h, w) / 2
  const k = r * 1.33 // a cubic with its controls this far out bulges about r: a round end
  const [L, R] = [r, w - r]
  const along = (f: number) => L + (R - L) * f
  const pts = [
    [L + r * 0.3, h * 0.1],
    [along(0.35), h * 0.02],
    [along(0.7), h * 0.06],
    [R, h * 0.03],
    [R + k, h * 0.03],
    [R + k, h * 0.97],
    [R, h * 0.97],
    [along(0.6), h],
    [along(0.3), h * 0.94],
    [L, h * 0.96],
    [L - k, h * 0.98],
    [L - k * 0.95, h * 0.04],
    [L + r * 0.9, h * 0.04], // not 0: the round cap would poke above the code view and clip
  ].map(([x, y]) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`)
  return `M${pts[0]} C${pts.slice(1, 4).join(' ')} C${pts.slice(4, 7).join(' ')} C${pts.slice(7, 10).join(' ')} C${pts.slice(10).join(' ')}`
}

const SVG = 'http://www.w3.org/2000/svg'
const svg = (tag: string, attrs: Record<string, string | number> = {}) => {
  const e = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  return e
}
type DoodleItem = Of<'doodle'>['strokes'][number]

/** When each item of a doodle starts and ends: in order, unless one says otherwise. */
export function doodleTimes(
  strokes: Of<'doodle'>['strokes'],
  at = 0,
): { start: number; end: number }[] {
  let clock = at
  return strokes.map((item) => {
    const start = item.at ?? clock
    clock = start + item.seconds
    return { start, end: clock }
  })
}

/** A marker pen with its tip at 0,0, in the doodle's coordinates. */
const PEN: Record<string, string | number>[] = [
  { d: 'M-13 -46 L-7 -16 L0 0 L7 -16 L13 -46 Z', fill: 'var(--panel)' },
  { d: 'M-5 -11 L0 0 L5 -11 Z', fill: 'var(--fg)' },
  { d: 'M-14 -46 H14 V-58 H-14 Z', fill: 'var(--fg)' },
  { d: 'M-14 -58 H14 V-158 Q14 -170 0 -170 Q-14 -170 -14 -158 Z', fill: 'var(--accent)' },
  {
    d: 'M-6 -66 V-152',
    fill: 'none',
    stroke: 'var(--panel)',
    'stroke-width': 4,
    'stroke-linecap': 'round',
    opacity: 0.55,
  },
]

function mountStroke(
  parts: { ink: Element; dots: Element },
  item: Extract<DoodleItem, { d: string }>,
) {
  const path = svg('path', {
    d: item.d,
    fill: 'none',
    stroke: `var(--${item.tone})`,
    'stroke-width': item.width,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    // Dashes measured as a share of the path, however long it is.
    pathLength: 1,
    'stroke-dasharray': '1 1',
  }) as SVGPathElement
  const fill = item.fill
    ? svg('path', { d: item.d, fill: `var(--${item.fill})`, stroke: 'none' })
    : null
  if (fill) parts.ink.append(fill)
  parts.ink.append(path)
  const flow = item.flow
  const dots = flow
    ? Array.from({ length: flow.count }, () =>
        svg('circle', { r: flow.size, fill: `var(--${flow.tone})` }),
      )
    : []
  parts.dots.append(...dots)
  return { path, fill, dots, flow }
}

/**
 * A hand-drawn ring over mono code, inside `text`. Mono text makes a column 1ch,
 * measured once per draw from a probe; offsetWidth, not the on-screen box, so a
 * transition's scale doesn't move it.
 */
function codeRing(text: HTMLElement) {
  // No size until drawn: an SVG's default 300 by 150 would widen narrow code and shrink its font.
  const ring = svg('svg', { class: 'run-ring', width: 0, height: 0 })
  const loop = svg('path', { pathLength: 1, 'stroke-dasharray': '1 1' })
  ring.append(loop)
  const probe = el('span', 'arr-probe', '0000000000')
  text.append(ring, probe)
  /**
   * The column and row the code is set on.
   *
   * The probe is a fixed string in a mono font and the line height comes from the
   * stylesheet, so neither varies with `t`: measuring once is what the rest of
   * the block already assumes. Measuring per frame also meant the ring's geometry
   * came out of whatever layout happened to be settled at that moment, which is
   * not something the render contract promises.
   *
   * A measurement is only kept once it is real. Before the text has been laid out
   * — and in any DOM without a layout engine — offsetWidth is 0 and lineHeight is
   * NaN, and writing those produced `height="NaN"` and a viewBox of the same.
   */
  let grid: { ch: number; row: number } | undefined
  const measure = () => {
    if (grid) return grid
    const ch = probe.offsetWidth / 10
    const row = parseFloat(getComputedStyle(text).lineHeight)
    if (ch > 0 && row > 0) grid = { ch, row }
    return grid
  }
  /** Line from 1, column from 0; hidden when `at` is null. */
  const draw = (at: { line: number; col: number; length: number; p: number } | null) => {
    // Out of layout when hidden, so a stale ring can't widen the code while it's being fitted.
    ring.style.display = at ? '' : 'none'
    if (!at) {
      // Hiding it is not enough. Left as they were, the size and position still
      // say where the ring last was, so this frame's drawing depends on the one
      // before it — the same way the doodle pen did.
      for (const name of ['width', 'height', 'viewBox'])
        ring.setAttribute(name, name === 'viewBox' ? '0 0 0 0' : '0')
      ring.style.left = ''
      ring.style.top = ''
      loop.setAttribute('d', '')
      loop.setAttribute('stroke-dashoffset', '0')
      return
    }
    const measured = measure()
    // Nothing sensible to draw yet; better an invisible ring for a frame than a
    // ring of NaN that stays wrong for the rest of the scene.
    if (!measured) {
      ring.style.display = 'none'
      return
    }
    const { ch, row } = measured
    // A column of room each side, and the line's own height: clear of the text and of the lines around it.
    const w = Math.round((at.length + 2) * ch)
    const h = Math.round(row)
    ring.setAttribute('width', String(w))
    ring.setAttribute('height', String(h))
    ring.setAttribute('viewBox', `0 0 ${w} ${h}`)
    ring.style.left = `${Math.round((at.col - 1) * ch)}px`
    ring.style.top = `${Math.round((at.line - 1) * row)}px`
    loop.setAttribute('d', ringPath(w, h))
    loop.setAttribute('stroke-dashoffset', String(Math.round((1 - at.p) * 1000) / 1000))
  }
  /** Put the ring back after `text`'s contents are replaced. */
  draw.attach = () => text.append(ring, probe)
  return draw
}

/**
 * The built-in blocks, written out so the type checker can insist every one of
 * the schema's types has a definition. It is not the way in: `blockDef` is, and
 * it answers for registered blocks too. Nothing outside this file reads it.
 */
const BUILT_IN: { [T in Block['type']]: BlockDef<Of<T>> } = {
  /**
   * Stands in for a block the project brings itself.
   *
   * The player swaps in the project's own plugin before this is reached, so this
   * draws only when there is nothing to swap in: the project names a plugin it
   * does not carry, or the plugin failed to compile. It says which, rather than
   * leaving a blank where a block should be.
   */
  plugin: defineBlock({
    type: 'plugin',
    css: `
.block-missing { font-family: var(--mono); font-size: calc(1.1 * var(--u)); color: var(--muted); border: 1px dashed currentColor; border-radius: .4em; padding: .6em .8em }
`,
    needs: (b) => b.at ?? 0,
    mount(root, b) {
      root.append(el('div', 'block-missing', `No plugin “${esc(b.use)}” in this project.`))
      return () => {}
    },
  }),
  eyebrow: defineBlock({
    type: 'eyebrow',
    css: `
.eyebrow { font-family: var(--mono); font-size: calc(1.25 * var(--u)); letter-spacing: .14em; text-transform: uppercase; color: var(--accent) }
`,
    needs: (b) => (b.at ?? 0) + REVEAL,
    mount(root, b) {
      const line = el('div', 'eyebrow', esc(b.text))
      root.append(line)
      return (local) => drift(line, local - (b.at ?? 0), 0.05, 9)
    },
  }),
  headline: defineBlock({
    type: 'headline',
    css: `
.headline { font-family: var(--display); font-weight: 800; font-size: calc(3.9 * var(--u)); line-height: 1.05; letter-spacing: -0.02em; margin: 0; text-wrap: balance }
.headline em { font-style: normal; color: var(--accent) }
`,
    needs: (b) => (b.at ?? 0) + REVEAL,
    mount(root, b) {
      const text = esc(b.text)
      const accent = b.accent ? esc(b.accent) : ''
      const i = accent ? text.lastIndexOf(accent) : -1
      const html =
        i < 0 ? text : `${text.slice(0, i)}<em>${accent}</em>${text.slice(i + accent.length)}`
      const h = el('h2', 'headline', html)
      root.append(h)
      // The headline sways furthest and the text least, so the two read as
      // parallax rather than as one slab moving.
      return (local) => drift(h, local - (b.at ?? 0), 0.1, 7)
    },
  }),
  text: defineBlock({
    type: 'text',
    needs: (b) => (b.at ?? 0) + REVEAL,
    mount(root, b) {
      const para = el('p', 'text', esc(b.text))
      root.append(para)
      return (local) => drift(para, local - (b.at ?? 0), 0.06, 11)
    },
  }),
  code: defineBlock({
    type: 'code',
    needs: typing,
    mount: (root, b) =>
      typer(
        b.label,
        b.source,
        b.cps ?? DEFAULT_CPS,
        (s) => highlight(b.lang, s),
        'code',
      )(root, b.at ?? 0),
  }),
  editor: defineBlock({
    type: 'editor',
    css: `
.editor { --ed-line: 1.55em; font-variant-ligatures: none; font-family: var(--mono); font-size: calc(2.2 * var(--u)); background: #1e1e1e; color: #d4d4d4; border-radius: 10px; overflow: hidden; box-shadow: 0 calc(.8 * var(--u)) calc(2.4 * var(--u)) rgb(0 0 0 / .3) }
.ed-tabs { background: #252526; display: flex; font-size: .8em }
.ed-tab { background: #1e1e1e; color: #fff; padding: .7em 1.6em; border-top: 2px solid #007acc }
.ed-tab.off { background: #2d2d2d; color: #969696; border-top-color: transparent }
.ed-view { --ed-line: 1.55em; position: relative; overflow: hidden }
.ed-scroller { display: flex; position: relative; line-height: var(--ed-line) }
.ed-current { position: absolute; left: 0; right: 0; height: var(--ed-line); background: #2a2d2e; outline: 1px solid #333 }
.ed-gutter, .ed-code { position: relative; margin: 0; font: inherit; line-height: inherit; white-space: pre }
.ed-gutter { color: #858585; text-align: right; padding: 0 1.2em 0 .8em; flex: none }
.ed-code { flex: 1 }
.ed-caret { display: inline-block; width: 2px; height: 1.2em; background: #aeafad; vertical-align: -0.25em }
.ed-caret[hidden] { visibility: hidden }
.ed-thumb { position: absolute; right: 0; width: .7em; background: rgb(121 121 121 / .4) }
.ed-thumb[hidden] { display: none }
.ed-status { display: flex; justify-content: space-between; background: #007acc; color: #fff; font-size: .7em; padding: .3em 1em }
.editor .k { color: #569cd6 } .editor .s { color: #ce9178 } .editor .c { color: #6a9955; font-style: normal } .editor .n { color: #b5cea8 } .editor .f { color: #dcdcaa }
.ed-panes { display: grid; gap: calc(1.2 * var(--u)) }
.ed-panes > .ed-side { display: grid; grid-auto-rows: min-content }
.ed-side .ed-tab { background: #2d2d2d; color: #c8c8c8; border-top-color: transparent }
.ed-side.off { opacity: .72 }
.ed-side.off .ed-view { filter: saturate(.7) }
`,
    needs: typing,
    mount(root, b, ctx) {
      const at = b.at ?? 0
      const cps = b.cps ?? DEFAULT_CPS
      const fits: (() => void)[] = []
      const box = el('div', 'editor')
      const tabs = el('div', 'ed-tabs')
      // The file being typed is always the first; the others are context.
      const names = [b.file, ...b.files.map((f) => f.name)]
      const panes = sideBySide(b.split, ctx.format, names.length)
      // Only the typed file gets a tab when there is no room to show the
      // others: an editor block never switches tabs, so a tab that cannot be
      // opened is a promise the scene does not keep.
      tabs.append(el('span', 'ed-tab', esc(b.file)))
      const view = el('div', 'ed-view')
      view.style.height = `calc(${b.rows} * var(--ed-line))`
      const scroller = el('div', 'ed-scroller')
      const current = el('div', 'ed-current')
      const gutter = el('pre', 'ed-gutter')
      const code = el('pre', 'ed-code')
      const typed = el('span', 'typed')
      const caret = el('span', 'ed-caret')
      code.append(typed, caret)
      scroller.append(current, gutter, code)
      const thumb = el('div', 'ed-thumb')
      view.append(scroller, thumb)
      const position = el('span', '')
      const status = el('div', 'ed-status')
      status.append(position, el('span', '', `Spaces: 4 &nbsp; UTF-8 &nbsp; ${LANG_NAMES[b.lang]}`))
      box.append(tabs, view, status)
      if (panes) {
        // Side by side, the typed file first and the rest beside it, already
        // written: they are what the typed one is being explained against.
        // Each keeps its own name on it, because a column of code with no name
        // over it is a column of code nobody can place.
        const grid = el('div', 'ed-panes')
        grid.style.gridTemplateColumns = `repeat(${names.length}, minmax(0, 1fr))`
        tabs.remove()
        const mine = el('div', 'ed-side')
        mine.append(el('div', 'ed-tabs', `<span class="ed-tab">${esc(b.file)}</span>`))
        mine.append(box)
        grid.append(mine)
        for (const file of b.files) {
          const side = el('div', 'ed-side off')
          side.append(el('div', 'ed-tabs', `<span class="ed-tab">${esc(file.name)}</span>`))
          const pane = el('div', 'editor')
          const paneView = el('div', 'ed-view')
          paneView.style.height = `calc(${b.rows} * var(--ed-line))`
          const paneScroller = el('div', 'ed-scroller')
          const lines = file.source.split('\n').length
          const paneGutter = el(
            'pre',
            'ed-gutter',
            Array.from({ length: lines }, (_, i) => i + 1).join('\n'),
          )
          paneGutter.style.minWidth = `${String(lines).length + 1}ch`
          const paneCode = el('pre', 'ed-code')
          paneCode.innerHTML = highlight(b.lang, file.source)
          paneScroller.append(paneGutter, paneCode)
          paneView.append(paneScroller)
          // The same status bar as the typed pane, so the two columns are the
          // same height: a short file beside a long one should sit level with
          // it, not float half an inch higher.
          const paneStatus = el('div', 'ed-status')
          paneStatus.append(
            el('span', '', ''),
            el('span', '', `UTF-8 &nbsp; ${LANG_NAMES[b.lang]}`),
          )
          pane.append(paneView, paneStatus)
          side.append(pane)
          grid.append(side)
          // Fitted on its own, since a short file beside a long one should not
          // be shrunk to the long one's size.
          fits.push(fitOnce(paneView, pane))
        }
        root.append(grid)
      } else root.append(box)

      const total = b.source.split('\n').length
      const numbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1).join('\n')
      gutter.style.minWidth = `${String(total).length + 1}ch`
      // The font scales this, so rows, numbers and scrolling stay in step.
      const fit = fitOnce(view)
      let shown = -1
      let shownLine = -1
      return (local) => {
        if (!fit.done) {
          typed.innerHTML = highlight(b.lang, b.source)
          fit()
          for (const paneFit of fits) paneFit()
          shown = -1
        }
        const v = editorView(b.source, b.rows, cps, local - at)
        if (v.typed !== shown) {
          typed.innerHTML = highlight(b.lang, b.source.slice(0, v.typed))
          position.textContent = `Ln ${v.line + 1}, Col ${v.col + 1}`
          shown = v.typed
        }
        if (v.line !== shownLine) {
          gutter.textContent = numbers(v.line + 1)
          current.style.top = `calc(${v.line} * var(--ed-line))`
          shownLine = v.line
        }
        scroller.style.transform = `translateY(calc(${-v.scroll} * var(--ed-line)))`
        const hidden = Math.max(0, total - b.rows)
        thumb.hidden = !hidden
        thumb.style.height = `${(b.rows / total) * 100}%`
        thumb.style.top = `${(v.scroll / (hidden || 1)) * (100 - (b.rows / total) * 100)}%`
        // Solid while typing, then a steady blink.
        caret.hidden = local < at || (v.typed >= b.source.length && Math.floor(local * 2) % 2 === 1)
      }
    },
  }),
  stack: defineBlock({
    type: 'stack',
    css: `
.stk { display: grid; gap: calc(2 * var(--u)) }
.stk-pile { display: flex; flex-direction: column; justify-content: flex-end; gap: calc(.8 * var(--u)); min-height: calc(26 * var(--u)) }
.stk-frame { display: flex; flex-wrap: wrap; align-items: center; gap: calc(1.6 * var(--u)); padding: calc(1 * var(--u)) calc(1.6 * var(--u)); background: var(--box); border: calc(.2 * var(--u)) solid var(--line); border-radius: 6px }
.stk-frame.top { border-color: var(--accent) }
.stk-frame em { font-family: var(--mono); font-style: normal; font-size: calc(2.2 * var(--u)); color: var(--accent); min-width: 8em }
.stk-var { display: inline-flex; align-items: baseline; gap: .4em; font-family: var(--mono); font-variant-ligatures: none; font-size: calc(2.6 * var(--u)) }
.stk-var i { font-style: normal; color: var(--muted) }
.stk-var b { font-weight: 500; color: var(--fg) }
.stk-var.on b { color: var(--good) }
`,
    needs: (b) => Math.max(b.at ?? 0, ...stepTimes(b).map((t) => t.end)),
    mount(root, b) {
      const box = el('div', 'stk')
      const pile = el('div', 'stk-pile')
      const note = el('div', 'arr-note')
      box.append(pile, note)
      root.append(box)
      let shown = ''
      return (local) => {
        const view = stackView(b, local)
        const html = view.frames
          .map((f, i) => {
            const vars = Object.entries(f.vars)
              .map(
                ([k, v]) =>
                  `<span class="stk-var${f.changed === k ? ' on' : ''}"><i>${esc(k)}</i><b>${esc(String(v))}</b></span>`,
              )
              .join('')
            const top = i === view.frames.length - 1 ? ' top' : ''
            return `<div class="stk-frame${top}" style="opacity:${Math.round(f.opacity * 100) / 100}"><em>${esc(f.name)}</em>${vars}</div>`
          })
          .reverse()
          .join('')
        if (html !== shown) {
          pile.innerHTML = html
          shown = html
        }
        note.textContent = view.note
      }
    },
  }),
  run: defineBlock({
    type: 'run',
    formats: {
      '9:16': `
.run { grid-template-columns: minmax(0, 1fr) }
.run-side { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start }
.run .stk-pile { min-height: 0 }
.run-panel[data-part="array"] { grid-column: 1 / -1 }
/* A panel left alone on its row, like output with no stack, takes the full width. The array always has its own row. */
.run-side > :only-child, .run-side > [data-part="array"] + :last-child { grid-column: 1 / -1 }
.run .editor { font-size: calc(1.45 * var(--u)) }
.run, .run-main, .run-side { gap: calc(1.2 * var(--u)) }
.run .arr-note { font-size: calc(2.4 * var(--u)) }
.run .stk-frame { padding: calc(.6 * var(--u)) calc(1.2 * var(--u)) }
.run .stk-var { font-size: calc(2 * var(--u)) }
.run .stk-frame em { font-size: calc(1.8 * var(--u)) }
`,
    },
    css: `
.run { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: calc(2.4 * var(--u)); align-items: start }
.run-main { display: grid; gap: calc(1.6 * var(--u)); min-width: 0 }
.run-side { display: grid; gap: calc(1.6 * var(--u)); min-width: 0 }
.run-panel { background: var(--box); border: calc(.15 * var(--u)) solid var(--line); border-radius: 8px; padding: calc(1.2 * var(--u)) calc(1.6 * var(--u)) }
.run-title { font-family: var(--mono); font-size: calc(1.5 * var(--u)); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-bottom: calc(.8 * var(--u)) }
.run-out { margin: 0; min-height: 3.1em; font-family: var(--mono); font-variant-ligatures: none; font-size: calc(2.2 * var(--u)); line-height: 1.55; color: var(--good); white-space: pre-wrap }
.run-more { font-family: var(--mono); font-size: calc(1.6 * var(--u)); color: var(--muted); text-align: center }
.run-items { display: flex; flex-wrap: wrap; gap: calc(.8 * var(--u)); min-height: calc(4.4 * var(--u)) }
.run-items span { font-family: var(--mono); font-size: calc(1.9 * var(--u)); padding: calc(.5 * var(--u)) calc(1.2 * var(--u)); border: calc(.15 * var(--u)) solid var(--accent); border-radius: 6px; color: var(--fg) }
.run-ring { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none }
.run-ring path { fill: none; stroke: #f2a33a; stroke-width: calc(.18 * var(--u)); stroke-linecap: round }
.run-out { font-size: calc(1.8 * var(--u)) }
.run-code.ed-panes { display: grid; gap: calc(1.2 * var(--u)); background: none; box-shadow: none }
.run-code.ed-panes > .ed-side { min-width: 0 }
`,
    needs: (b) => Math.max(b.at ?? 0, ...stepTimes(b).map((t) => t.end)),
    mount(root, b, ctx) {
      const box = el('div', 'run')
      const files = runTabs(b)
      const panes = sideBySide(b.split, ctx.format, files.length)
      const code = el('div', panes ? 'run-code ed-panes' : 'editor run-code')
      code.dataset.part = 'code'
      if (panes) code.style.gridTemplateColumns = `repeat(${files.length}, minmax(0, 1fr))`

      // Fitted to the longest line of any tab, so switching tabs never changes
      // the size of the text. In split view each pane is fitted to the same
      // line for the same reason: two columns of code set at different sizes
      // read as two different things.
      const widest = files.reduce((w, f) =>
        Math.max(...f.source.split('\n').map((l) => l.length)) >
        Math.max(...w.source.split('\n').map((l) => l.length))
          ? f
          : w,
      )

      /** One column of code: its own gutter, its own line, its own ring. */
      const pane = (file: { name: string; source: string }, named: boolean) => {
        const shell = el('div', named ? 'ed-side editor' : 'editor')
        const tabs = el('div', 'ed-tabs')
        const tabEls = named
          ? [el('span', 'ed-tab', esc(file.name))]
          : files.map((f) => el('span', 'ed-tab', esc(f.name)))
        tabs.append(...tabEls)
        const view = el('div', 'ed-view')
        view.style.height = `calc(${b.rows} * var(--ed-line))`
        const scroller = el('div', 'ed-scroller')
        const current = el('div', 'ed-current')
        const gutter = el('pre', 'ed-gutter')
        const text = el('pre', 'ed-code')
        const drawRing = codeRing(text)
        const show = (source: string) => {
          const lines = source.split('\n').length
          gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n')
          gutter.style.minWidth = `${String(lines).length + 1}ch`
          text.innerHTML = highlight(b.lang, source)
          drawRing.attach()
        }
        show(widest.source)
        scroller.append(current, gutter, text)
        view.append(scroller)
        const position = el('span', '')
        const status = el('div', 'ed-status')
        status.append(position, el('span', '', `UTF-8 &nbsp; ${LANG_NAMES[b.lang]}`))
        shell.append(tabs, view, status)
        return {
          shell,
          tabEls,
          view,
          scroller,
          current,
          position,
          show,
          drawRing,
          fit: fitOnce(view, shell),
        }
      }

      const columns = panes ? files.map((f) => pane(f, true)) : [pane(files[0]!, false)]
      code.append(...columns.map((c) => c.shell))
      const note = el('div', 'arr-note run-note')
      const left = el('div', 'run-main')
      left.append(code, note)

      const side = el('div', 'run-side')
      const panel = (part: string, title: string, body: HTMLElement) => {
        const p = el('div', 'run-panel')
        p.dataset.part = part
        p.append(el('div', 'run-title', esc(title)), body)
        side.append(p)
        return p
      }
      // The values reuse the array block whole, driven by the steps' moves at the steps' times.
      let moveValues: ((local: number) => void) | null = null
      if (b.values) {
        const times = stepTimes(b)
        const moves: ArrayBlock = {
          type: 'array',
          count: false,
          values: b.values,
          steps: b.steps.flatMap((step, n) =>
            step.array
              ? [{ ...step.array, at: times[n].start, seconds: times[n].end - times[n].start }]
              : [],
          ),
        }
        const body = el('div', '')
        panel('array', 'Values', body)
        moveValues = BUILT_IN.array.mount(body, moves, ctx)
      }
      const pile = el('div', 'stk-pile')
      const out = el('pre', 'run-out')
      if (b.panels.includes('stack')) panel('stack', 'Stack', pile)
      if (b.panels.includes('output')) panel('output', 'Output', out)
      const chips = Object.fromEntries(
        b.boxes.map((x) => [x.id, panel(x.id, x.label, el('div', 'run-items')).lastElementChild!]),
      )
      box.append(left, side)
      root.append(box)

      let shownTab = -1
      const shown: Record<string, string> = {}
      const put = (key: string, target: Element, html: string) => {
        if (shown[key] === html) return
        target.innerHTML = html
        shown[key] = html
      }
      const fade = (o: number) => (o < 1 ? ` style="opacity:${o}"` : '')
      return (local) => {
        if (!columns[0]!.fit.done) {
          for (const c of columns) {
            // Sized on the widest file, then filled with its own: every pane
            // is set at the same size whatever it holds.
            c.show(widest.source)
            c.drawRing(null)
            c.fit()
          }
          if (panes) columns.forEach((c, i) => c.show(files[i]!.source))
          shownTab = -1
        }
        moveValues?.(local)
        const v = runView(b, local)
        if (v.tab !== shownTab) {
          // Side by side, every pane keeps its own file and only the mark of
          // which one is running moves; behind a tab strip, the one pane shows
          // whichever file is running.
          if (panes) columns.forEach((c, i) => c.shell.classList.toggle('off', i !== v.tab))
          else {
            columns[0]!.show(files[v.tab]!.source)
            columns[0]!.tabEls.forEach((t, i) => t.classList.toggle('off', i !== v.tab))
          }
          shownTab = v.tab
        }
        columns.forEach((c, i) => {
          const here = panes ? i === v.tab : true
          const source = panes ? files[i]!.source : files[v.tab]!.source
          c.current.hidden = !here || !v.line
          c.current.style.top = `calc(${v.line - 1} * var(--ed-line))`
          // Only the running file scrolls: a pane the viewer is reading for
          // context should not move under them.
          c.scroller.style.transform = `translateY(calc(${here ? -v.scroll : 0} * var(--ed-line)))`
          c.position.textContent = here && v.line ? `Ln ${v.line}` : ''
          const col =
            here && v.ring ? (source.split('\n')[v.ring.line - 1] ?? '').indexOf(v.ring.text) : -1
          c.drawRing(
            here && v.ring && col >= 0
              ? { line: v.ring.line, col, length: v.ring.text.length, p: v.ring.p }
              : null,
          )
        })
        // Deep recursion: the top frames, and a count of the rest.
        const hidden = Math.max(0, v.frames.length - RUN_FRAMES)
        put(
          'stack',
          pile,
          v.frames
            .map((f, i) => {
              if (i < hidden)
                return i === hidden - 1 ? `<div class="run-more">+${hidden} more</div>` : ''
              const top = i === v.frames.length - 1 && f.opacity === 1 ? ' top' : ''
              const vars = Object.entries(f.vars)
                .map(
                  ([k, val]) =>
                    `<span class="stk-var${top && v.changed.includes(k) ? ' on' : ''}"><i>${esc(k)}</i><b>${esc(String(val))}</b></span>`,
                )
                .join('')
              return `<div class="stk-frame${top}"${fade(f.opacity)}><em>${esc(f.name)}</em>${vars}</div>`
            })
            .reverse()
            .join(''),
        )
        put(
          'out',
          out,
          v.output.map((o) => `<span${fade(o.opacity)}>${esc(o.text)}\n</span>`).join(''),
        )
        for (const [id, list] of Object.entries(v.boxes)) {
          put(
            id,
            chips[id],
            list.map((x) => `<span${fade(x.opacity)}>${esc(x.text)}</span>`).join(''),
          )
        }
        for (const part of box.querySelectorAll<HTMLElement>('[data-part]')) {
          part.classList.toggle('dim', !!v.focus && !v.focus.includes(part.dataset.part!))
        }
        note.textContent = v.note
      }
    },
  }),
  revise: defineBlock({
    type: 'revise',
    formats: {
      '9:16': `
.rev { grid-template-columns: minmax(0, 1fr) }
.rev .editor { font-size: calc(1.45 * var(--u)) }
.rev-card h3 { font-size: calc(3 * var(--u)) }
`,
    },
    // `.rev .ed-code` and `.rev .ed-tabs` are not here: those are a revise
    // styling the editor nested inside it, which belongs to neither block alone.
    css: `
.rev { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: calc(2.4 * var(--u)); align-items: start }
.rev-code { min-width: 0 }
.rev-count { margin-left: auto; padding: 0 1.2em; color: #858585 }
.rev-layers { position: relative; flex: 1 }
.rev-before { position: absolute; inset: 0 }
.rev-line { min-height: var(--ed-line) }
.rev-line.chg { background: rgb(229 83 75 / .13); box-shadow: inset .25em 0 0 #e5534b }
.rev-card { display: grid; gap: calc(1.2 * var(--u)); align-content: start }
.rev-head { display: flex; justify-content: space-between; align-items: center; gap: 1em; font-family: var(--mono); font-size: calc(1.5 * var(--u)); letter-spacing: .08em; color: var(--muted) }
.rev-head em { font-style: normal; color: var(--accent); border: calc(.15 * var(--u)) solid var(--accent); border-radius: 999px; padding: .2em .9em; letter-spacing: 0 }
.rev-card h3 { margin: 0; font-family: var(--display); font-size: calc(3.4 * var(--u)); line-height: 1.15; color: var(--fg) }
.rev-card p { margin: 0; font-size: calc(2 * var(--u)); line-height: 1.45; color: var(--muted) }
.rev-chapters { grid-column: 1 / -1; display: flex; gap: calc(1.6 * var(--u)) }
.rev-ch { flex: 1; display: grid; gap: calc(.6 * var(--u)) }
.rev-ch span { font-family: var(--mono); font-size: calc(1.4 * var(--u)); letter-spacing: .08em; text-transform: uppercase; color: var(--muted) }
.rev-ch.on span { color: var(--accent) }
.rev-ch b { display: block; height: calc(.35 * var(--u)); background: var(--line); border-radius: 99px; overflow: hidden }
.rev-ch i { display: block; height: 100%; background: var(--accent) }
`,
    needs: (b) => Math.max(b.at ?? 0, ...stepTimes(b).map((t) => t.end)),
    mount(root, b) {
      const box = el('div', 'rev')
      const code = el('div', 'editor rev-code')
      const tabs = el('div', 'ed-tabs')
      const count = el('span', 'rev-count')
      tabs.append(el('span', 'ed-tab', esc(b.file)), count)
      const view = el('div', 'ed-view')
      view.style.height = `calc(${b.rows} * var(--ed-line))`
      const scroller = el('div', 'ed-scroller')
      const gutter = el('pre', 'ed-gutter')
      const layers = el('div', 'rev-layers')
      const before = el('pre', 'ed-code rev-before')
      const after = el('pre', 'ed-code')
      layers.append(after, before)
      const drawRing = codeRing(after)
      scroller.append(gutter, layers)
      view.append(scroller)
      code.append(tabs, view)
      const card = el('div', 'rev-card')
      const chapters = el('div', 'rev-chapters')
      const bars = b.chapters.map((name) => {
        const ch = el('div', 'rev-ch')
        const fill = el('i', '')
        const bar = el('b', '')
        bar.append(fill)
        ch.append(el('span', '', esc(name)), bar)
        chapters.append(ch)
        return { ch, fill }
      })
      box.append(code, card)
      if (bars.length) box.append(chapters)
      root.append(box)

      const html = (source: string, changed: number[] = []) =>
        source
          .split('\n')
          .map(
            (line, i) =>
              `<div class="rev-line${changed.includes(i) ? ' chg' : ''}">${highlight(b.lang, line) || ' '}</div>`,
          )
          .join('')
      const steps = b.steps.length
      const pad = (n: number) => String(n).padStart(2, '0')
      // Sized once against the widest version, so the font holds still across steps.
      const widest = b.steps.reduce(
        (w, step) => Math.max(w, ...step.source.split('\n').map((l) => l.length)),
        0,
      )
      const fit = fitOnce(view, code)
      let shown = -1
      return (local) => {
        if (!fit.done) {
          after.innerHTML = html('0'.repeat(widest))
          drawRing.attach()
          drawRing(null)
          fit()
          shown = -1
        }
        const v = reviseView(b, local)
        if (v.step !== shown) {
          const source = b.steps[v.step].source
          const lines = source.split('\n').length
          after.innerHTML = html(source, v.changed)
          drawRing.attach()
          before.innerHTML = v.step ? html(b.steps[v.step - 1].source) : ''
          gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n')
          gutter.style.minWidth = `${String(lines).length + 1}ch`
          count.textContent = `${lines} lines`
          const c = v.card
          card.innerHTML = c
            ? `<div class="rev-head"><span>STEP ${pad(v.step + 1)} / ${pad(steps)}</span>${c.tag ? `<em>${esc(c.tag)}</em>` : ''}</div><h3>${esc(c.title)}</h3>${c.text ? `<p>${esc(c.text)}</p>` : ''}`
            : ''
          shown = v.step
        }
        const fade = ease(v.p / 0.6)
        after.style.opacity = String(v.step ? fade : v.p > 0 ? fade : 0)
        before.style.opacity = String(v.step ? 1 - fade : 0)
        card.style.opacity = String(v.cardIsNew ? fade : 1)
        scroller.style.transform = `translateY(calc(${-v.scroll} * var(--ed-line)))`
        drawRing(
          v.ring && v.ring.col >= 0
            ? {
                line: v.ring.line,
                col: v.ring.col,
                length: v.ring.text.length,
                p: clamp((v.p - 0.4) / 0.6),
              }
            : null,
        )
        bars.forEach(({ ch, fill }, i) => {
          fill.style.width = `${v.fills[i] * 100}%`
          ch.classList.toggle('on', i === v.chapter)
        })
      }
    },
  }),
  array: defineBlock({
    type: 'array',
    css: `
.array { --arr-rise: calc(9.5 * var(--u)); --arr-text: 4.2; padding-top: var(--arr-rise) }
.arr-row { position: relative; font-size: calc(var(--arr-text) * var(--u)); height: calc(8 * var(--u)); margin-bottom: var(--arr-rise) }
.arr-cell { position: absolute; top: 0; width: calc(100% / var(--n) - .8 * var(--u)); height: 100%; display: flex; align-items: center; justify-content: center; font-family: var(--mono); font-variant-ligatures: none; background: var(--box); border: calc(.25 * var(--u)) solid var(--line); border-radius: 6px; color: var(--fg) }
.arr-probe { position: absolute; left: 0; top: 0; visibility: hidden; white-space: pre }
.arr-cell.on { border-color: var(--accent); color: var(--accent); z-index: 1 }
.arr-cell.done { border-color: var(--good); color: var(--good) }
.arr-cell.dim { opacity: .25 }
.arr-note { font-family: var(--display); font-size: calc(2.8 * var(--u)); text-align: center; min-height: 1.4em; color: var(--fg) }
.arr-count { font-family: var(--mono); font-size: calc(2.4 * var(--u)); text-align: center; color: var(--muted); margin-top: calc(.8 * var(--u)) }
`,
    needs: (b) => Math.max(b.at ?? 0, ...arrayTimes(b).map((t) => t.end)),
    mount(root, b) {
      const box = el('div', 'array')
      box.style.setProperty('--n', String(b.values.length))
      const row = el('div', 'arr-row')
      const cells = b.values.map((value) => el('div', 'arr-cell', esc(String(value))))
      row.append(...cells)
      const note = el('div', 'arr-note')
      const count = el('div', 'arr-count')
      const counts = b.count && b.steps.some((s) => s.do === 'compare')
      box.append(row, note)
      if (counts) box.append(count)
      root.append(box)
      let fitted = false
      return (local) => {
        // Once it has a size and its fonts: measure the widest value in the
        // theme's font, and shrink the text if it wouldn't fit inside a cell.
        if (!fitted && cells[0].clientWidth && document.fonts?.status !== 'loading') {
          fitted = true
          const probe = el('span', 'arr-probe')
          cells[0].append(probe)
          let widest = 0
          for (const value of b.values) {
            probe.textContent = String(value)
            widest = Math.max(widest, probe.getBoundingClientRect().width)
          }
          probe.remove()
          const style = getComputedStyle(cells[0])
          const inner =
            cells[0].clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          row.style.fontSize = `calc(var(--arr-text) * var(--u) * ${arrayTextScale(inner, widest)})`
        }
        const view = arrayView(b, local)
        view.items.forEach((it, i) => {
          cells[i].style.left = `calc(${it.x} * 100% / var(--n))`
          cells[i].style.transform = `translateY(calc(${-it.y} * var(--arr-rise)))`
          cells[i].classList.toggle('on', it.active)
          cells[i].classList.toggle('done', it.done)
          cells[i].classList.toggle('dim', it.dim)
        })
        note.textContent = view.note
        if (counts) count.textContent = `comparisons: ${view.compares}`
      }
    },
  }),
  terminal: defineBlock({
    type: 'terminal',
    needs: typing,
    mount: (root, b) =>
      typer(b.label, b.source, b.cps ?? DEFAULT_CPS, terminal, 'term')(root, b.at ?? 0),
  }),
  tree: defineBlock({
    type: 'tree',
    // The box itself is styled with .code and .term, in the scene's shared rules:
    // three blocks draw the same monospace panel. Only what a tree adds is here.
    css: `
.tree { line-height: 1.75 }
.tree .dir { color: var(--muted) }
`,
    revealsOwn: true,
    needs: (b) => (b.at ?? 0) + b.lines.length * 0.5 + REVEAL,
    mount(root, b) {
      const box = el('div', 'tree')
      const lines = b.lines.map((line) => {
        // A line ending in "/" is a folder.
        const row = el('div', line.trimEnd().endsWith('/') ? 'dir' : '', esc(line))
        box.append(row)
        return row
      })
      root.append(box)
      const fit = fitOnce(box)
      return (local) => {
        fit()
        lines.forEach((row, i) => {
          const since = local - (b.at ?? 0) - i * 0.5
          reveal(row, since)
          // Drawn in rather than just faded in: the line wipes from the left, so
          // the connector arrives before the name it points at. The connector is
          // part of the text the author wrote ("└ index.ts"), so this draws
          // their characters rather than inventing guides of its own.
          const w = EASES.out(clamp(since / REVEAL))
          row.style.clipPath = w >= 1 ? '' : `inset(0 ${dp((1 - w) * 100, 2)}% 0 0)`
        })
      }
    },
  }),
  stamp: defineBlock({
    type: 'stamp',
    css: `
.stamp { display: inline-block; font-family: var(--display); font-weight: 800; font-size: calc(2.6 * var(--u)); letter-spacing: .04em; padding: calc(.6 * var(--u)) calc(1.6 * var(--u)); border: calc(.35 * var(--u)) solid currentColor; border-radius: 4px; transform: rotate(-4deg) }
.stamp.good { color: var(--good) } .stamp.bad { color: var(--bad) }
`,
    needs: (b) => (b.at ?? 0) + REVEAL,
    mount(root, b) {
      const stamp = el('span', `stamp ${b.tone}`, esc(b.text))
      root.append(stamp)
      return (local) => {
        stamp.style.visibility = b.until !== undefined && local >= b.until ? 'hidden' : ''
      }
    },
  }),
  cards: defineBlock({
    type: 'cards',
    revealsOwn: true,
    formats: {
      '9:16': `
.cards { grid-template-columns: 1fr }
`,
    },
    css: `
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(calc(22 * var(--u)), 1fr)); gap: calc(1.6 * var(--u)) }
.card { border: 1px solid var(--line); border-radius: 4px; padding: calc(1.4 * var(--u)) calc(1.6 * var(--u)); background: var(--box) }
.card strong { display: block; font-family: var(--display); font-size: calc(2 * var(--u)); font-weight: 700 }
.card span { font-family: var(--mono); font-size: calc(1.25 * var(--u)); color: var(--muted) }
`,
    needs: (b) => (b.at ?? 0) + b.items.length * 0.3 + REVEAL,
    mount(root, b) {
      const box = el('div', 'cards')
      const cards = b.items.map((item) => {
        const card = el(
          'div',
          'card',
          `<strong>${esc(item.title)}</strong>${item.sub ? `<span>${esc(item.sub)}</span>` : ''}`,
        )
        box.append(card)
        return card
      })
      root.append(box)
      return (local) =>
        cards.forEach((card, i) => reveal(card, local - (b.at ?? 0) - i * 0.3, 'back'))
    },
  }),
  chips: defineBlock({
    type: 'chips',
    css: `
.chips { display: flex; flex-wrap: wrap; gap: calc(1 * var(--u)); align-items: center; font-size: calc(1.6 * var(--u)) }
.chips b { font-weight: 500; color: var(--muted); margin-right: calc(.6 * var(--u)) }
.chips span { border: 1px solid var(--accent); color: var(--accent); border-radius: 99px; padding: calc(.3 * var(--u)) calc(1.4 * var(--u)); font-family: var(--mono); font-size: calc(1.35 * var(--u)) }
`,
    revealsOwn: true,
    needs: (b) => (b.at ?? 0) + b.items.length * 0.3 + REVEAL,
    mount(root, b) {
      const box = el('div', 'chips', b.label ? `<b>${esc(b.label)}</b>` : '')
      const chips = b.items.map((item) => {
        const chip = el('span', '', esc(item))
        box.append(chip)
        return chip
      })
      root.append(box)
      return (local) =>
        chips.forEach((chip, i) => reveal(chip, local - (b.at ?? 0) - i * 0.3, 'back'))
    },
  }),
  icon: defineBlock({
    type: 'icon',
    // .icons is the row; .icon, the figure inside it, stays shared because gif
    // draws the same figure with a canvas in place of the img.
    css: `
.icons { display: flex; flex-wrap: wrap; justify-content: center; gap: calc(2.4 * var(--u)) }
`,
    revealsOwn: true,
    needs: (b) => (b.at ?? 0) + b.items.length * 0.3 + REVEAL,
    mount(root, b, ctx) {
      const box = el('div', 'icons')
      const items = b.items.map((item) => {
        const fig = el('div', 'icon')
        const img = document.createElement('img')
        img.alt = item.label ?? ''
        img.src = ctx.fileUrl(item.path)
        img.style.height = `calc(${b.size} * var(--u))`
        ctx.load(item.path, img)
        fig.append(img)
        if (item.label) fig.append(el('span', '', esc(item.label)))
        box.append(fig)
        return fig
      })
      root.append(box)
      return (local) => {
        const since = local - (b.at ?? 0)
        items.forEach((fig, i) => reveal(fig, since - i * 0.3, 'back'))
        // The breath goes on the box, not the figures: those carry reveal's own
        // transform, and a second writer would simply replace it.
        breathe(box, since, 0.012, 5)
      }
    },
  }),
  gif: defineBlock({
    type: 'gif',
    revealsOwn: true,
    needs: (b) => (b.at ?? 0) + REVEAL,
    mount(root, b, ctx) {
      const fig = el('div', 'icon gif')
      const { view, draw } = gifView(b.path, ctx, b)
      view.style.height = `calc(${b.size} * var(--u))`
      fig.append(view)
      if (b.label) fig.append(el('span', '', esc(b.label)))
      root.append(fig)
      return (local) => {
        const since = local - (b.at ?? 0)
        reveal(fig, since)
        draw(Math.max(0, since))
      }
    },
  }),
  doodle: defineBlock({
    type: 'doodle',
    css: `
.doodle { display: block; width: 100%; height: auto; overflow: visible }
.doodle-label { font-family: var(--display); font-weight: 700 }
.doodle-mono { font-family: var(--mono); font-weight: 500; white-space: pre; font-variant-ligatures: none }
`,
    // Every format shares one timeline, so the slower of the two drawings sets it.
    needs: (b) =>
      Math.max(
        (b.at ?? 0) + REVEAL,
        ...[b.strokes, b.tall?.strokes ?? []].flatMap((strokes) =>
          doodleTimes(strokes, b.at).map((t) => t.end),
        ),
      ),
    mount(root, b, ctx) {
      const art = doodleArt(b, ctx.format)
      const times = doodleTimes(art.strokes, b.at)
      const box = svg('svg', { class: 'doodle', viewBox: art.viewBox, role: 'img' })
      const ink = svg('g')
      if (b.wobble) {
        // A fixed seed, so the same wobble in every frame of every render.
        const filter = svg('filter', {
          id: 'wobble',
          x: '-5%',
          y: '-5%',
          width: '110%',
          height: '110%',
        })
        filter.append(
          svg('feTurbulence', { baseFrequency: 0.02, numOctaves: 2, seed: 4 }),
          svg('feDisplacementMap', { in: 'SourceGraphic', scale: 5 }),
        )
        box.append(filter)
        ink.setAttribute('filter', 'url(#wobble)')
      }
      // Over the wobble: it suits lines, but makes small words hard to read.
      const words = svg('g')
      const dots = svg('g')
      const pen = svg('g', { visibility: 'hidden' })
      const tilted = svg('g', { transform: 'rotate(26)' })
      for (const part of PEN) {
        tilted.append(
          svg('path', {
            stroke: 'var(--fg)',
            'stroke-width': 2.5,
            'stroke-linejoin': 'round',
            ...part,
          }),
        )
      }
      pen.append(tilted)
      box.append(ink, words, dots, pen)
      root.append(box)

      const items = art.strokes.map((item) => {
        if ('d' in item) return { item, stroke: mountStroke({ ink, dots }, item) }
        const label = svg('text', {
          class: item.mono ? 'doodle-label doodle-mono' : 'doodle-label',
          x: item.x,
          y: item.y,
          'font-size': item.size,
          fill: `var(--${item.tone})`,
        })
        words.append(label)
        return { item, label }
      })

      return (local) => {
        let tip: { x: number; y: number } | null = null
        items.forEach(({ item, stroke, label }, i) => {
          const { start, end } = times[i]
          const p = end > start ? clamp((local - start) / (end - start)) : local >= start ? 1 : 0
          const drawing = p > 0 && p < 1
          // An item's own exit, mirroring a block's: what was drawn fades away
          // instead of standing until the scene ends. A drawing that explains a
          // thing in parts needs the earlier part gone before the next one.
          const here = item.out == null ? 1 : 1 - EASES.in(clamp((local - item.out) / REVEAL))
          if (stroke) {
            const { path, fill, dots: moving, flow } = stroke
            const stroked = item as Extract<DoodleItem, { d: string }>
            path.setAttribute(
              'visibility',
              p > 0 && stroked.width > 0 && here > 0 ? 'visible' : 'hidden',
            )
            path.setAttribute('opacity', String(dp(here)))
            path.setAttribute('stroke-dashoffset', String(Math.round((1 - p) * 10000) / 10000))
            fill?.setAttribute(
              'opacity',
              String(Math.round(p * here * stroked.fillOpacity * 1000) / 1000),
            )
            const length = path.getTotalLength?.() ?? 0
            if (drawing && stroked.width > 0 && length) tip = path.getPointAtLength(length * p)
            if (flow) {
              const since = local - (flow.at ?? end)
              moving.forEach((dot, n) => {
                dot.setAttribute(
                  'visibility',
                  since >= 0 && length && here > 0 ? 'visible' : 'hidden',
                )
                dot.setAttribute('opacity', String(dp(here)))
                if (since < 0 || !length) return
                const along = (((n / flow.count) * length + since * flow.speed) % length) + length
                const at = path.getPointAtLength(along % length)
                dot.setAttribute('cx', at.x.toFixed(1))
                dot.setAttribute('cy', at.y.toFixed(1))
              })
            }
          } else if (label) {
            const words = (item as Extract<DoodleItem, { text: string }>).text
            const shown = words.slice(0, Math.ceil(words.length * p))
            if (label.textContent !== shown) label.textContent = shown
            label.setAttribute('opacity', String(dp(here)))
            if (drawing && 'x' in item) {
              const width = (label as SVGTextElement).getComputedTextLength?.() ?? 0
              tip = { x: item.x + width, y: item.y }
            }
          }
        })
        pen.setAttribute('visibility', b.pen && tip ? 'visible' : 'hidden')
        if (tip) {
          const { x, y } = tip as { x: number; y: number }
          pen.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
        } else {
          // Hiding it is not enough: left in place, the pen still carries where it
          // was last seen, so this moment's drawing depends on the one before it.
          pen.removeAttribute('transform')
        }
      }
    },
  }),
  stage3d: defineBlock({
    type: 'stage3d',
    css: `
.stage3d { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -1; display: block }
`,
    bleed: true,
    needs: (b) => (b.at ?? 0) + stage3dLength(b),
    mount(root, b, ctx) {
      const canvas = document.createElement('canvas')
      canvas.className = 'stage3d'
      canvas.width = ctx.width
      canvas.height = ctx.height
      root.append(canvas)
      let paint: ((seconds: number) => void) | undefined
      // Loaded on demand: 3D is a large library that most projects never use.
      ctx.wait(
        'stage3d',
        import('./stage3d/stage').then(async ({ mountStage }) => {
          paint = await mountStage(canvas, b, ctx)
        }),
      )
      return (local) => {
        canvas.style.visibility = local < (b.at ?? 0) ? 'hidden' : 'visible'
        // Hidden scenes draw too, to stay in step, but a 3D frame costs real GPU time.
        const scene = (root.getRootNode() as ShadowRoot).host as HTMLElement | undefined
        if (scene?.style.visibility === 'hidden') return
        paint?.(Math.max(0, local - (b.at ?? 0)))
      }
    },
  }),
  end: defineBlock({
    type: 'end',
    revealsOwn: true,
    formats: {
      '9:16': `
.end .text { font-size: calc(3 * var(--u)) }
`,
    },
    // .text is not here: the tagline shares the text block's paragraph rule, so
    // it stays in the scene's shared rules and this block only overrides its size.
    css: `
.block:has(> .end) { flex: 1; display: flex }
.end { display: flex; flex-direction: column; gap: calc(2 * var(--u)); align-items: center; justify-content: center; flex: 1; min-width: 0; text-align: center }
.wordmark { font-family: var(--display); font-weight: 800; font-size: calc(8 * var(--u)); line-height: 1; letter-spacing: -0.03em; margin: 0; white-space: nowrap; max-width: 100%; overflow: hidden; padding: .1em .12em }
.wordmark i { font-style: normal; color: var(--accent) }
.cmd { font-family: var(--mono); font-size: calc(2.2 * var(--u)); background: var(--accent); color: var(--bg); padding: calc(.6 * var(--u)) calc(1.6 * var(--u)); border-radius: 4px; font-weight: 600 }
.url { font-size: calc(1.7 * var(--u)); color: var(--muted) }
`,
    needs: (b) => (b.at ?? 0) + 3 * 0.8 + REVEAL,
    mount(root, b) {
      const box = el('div', 'end')
      const word = el('p', 'wordmark', esc(b.wordmark).replace(/\//g, '<i>/</i>'))
      const parts = [word]
      if (b.tagline) parts.push(el('p', 'text', esc(b.tagline)))
      if (b.command) parts.push(el('span', 'cmd', `$ ${esc(b.command)}`))
      if (b.url) parts.push(el('p', 'url', esc(b.url)))
      box.append(...parts)
      root.append(box)
      const fit = fitOnce(word)
      return (local) => {
        fit()
        parts.forEach((p, i) => reveal(p, local - (b.at ?? 0) - i * 0.8, 'back'))
      }
    },
  }),
}

const BY_TYPE = new Map<string, BlockDef<Block>>(
  Object.entries(BUILT_IN) as [string, BlockDef<Block>][],
)

/**
 * Add a block type beyond the nineteen above. `api` says which plugin API it was
 * built against, as every contribution declares: a block written for an older
 * `BlockCtx` is refused here rather than part-way through a render.
 *
 * The player side only: a scene can
 * only name a block the schema already knows, so a registered one is reachable
 * from a `custom` scene today and from the schema once it is composed from this
 * registry too (#152).
 */
export function registerBlock(def: BlockDef<Block> & { api: number }) {
  checkPluginId('block', def.type)
  checkApi('block', def.type, def.api)
  if (BY_TYPE.has(def.type)) throw new Error(`two blocks are named "${def.type}"`)
  // The schema first: a block the player can draw but no project can name is
  // worse than a loud failure, and this is the half that is easy to leave out.
  if (def.schema) registerBlockSchema(def.schema)
  BY_TYPE.set(def.type, def)
}

/** What draws this block type, registered or built in. */
export const blockDef = (type: string) => BY_TYPE.get(type)

/** Every block this build can draw, in the order they were registered. */
export const blockDefs = (): BlockDef<Block>[] => [...BY_TYPE.values()]

/** Wraps a block's plain rules in the host selector for one shape of frame. */
function forFormat(format: Format, css: string): string {
  return css
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith('/*')) return line
      const brace = line.indexOf('{')
      const selectors = line
        .slice(0, brace)
        .split(',')
        .map((s) => `:host([data-format="${format}"]) ${s.trim()}`)
        .join(', ')
      return `${selectors} ${line.slice(brace)}`
    })
    .join('\n')
}

/** Every registered block's own rules, in the order the blocks were registered. */
export const blockCss = () =>
  [...BY_TYPE.values()]
    .flatMap((d) => [
      d.css ?? '',
      ...Object.entries(d.formats ?? {}).map(([f, css]) => forFormat(f as Format, css)),
    ])
    .filter(Boolean)
    .join('\n')
