// What to do with the selected scene, and its form: its texts, timing,
// transition and either its blocks or its custom HTML, CSS and script.
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  IconArrowLeft,
  IconArrowRight,
  IconCode,
  IconCopy,
  IconGripVertical,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { z } from 'zod'
import {
  ArrayStepsSchema,
  ArrayValuesSchema,
  StackStepsSchema,
  RunStepsSchema,
  RunFilesSchema,
  ReviseStepsSchema,
  ReviseChaptersSchema,
  DoodleStrokesSchema,
  PluginPropsSchema,
  Stage3dActorsSchema,
  Stage3dCameraFieldSchema,
  Stage3dTimelineSchema,
  Stage3dWorldSchema,
  DoodleTallSchema,
  TRANSITIONS,
  type Block,
  type Project,
  type Scene,
} from '@/core/project/project'
import { blockDef } from '@/player/blocks'
import { SchemaForm } from './schema-form'
import { Button } from '@/client/components/ui/button'
import { Input } from '@/client/components/ui/input'
import { Select } from '@/client/components/ui/select'
import { Textarea } from '@/client/components/ui/textarea'
import { cn } from '@/client/lib/utils'
import { defaultSeconds } from '@/player/transitions'
import { DoodleBoard } from './doodle/board'
import { Field, JsonField } from './field'
import { IconButton } from './icon-button'
import { api, fileUrl } from './useProject'

const newId = () => `s${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 2).toString(36)}`

export function SceneActions(props: {
  scenes: Scene[]
  selected: string
  onSelect(id: string): void
  onChange(scenes: Scene[]): void
}) {
  const { scenes, onChange } = props
  const at = scenes.findIndex((s) => s.id === props.selected)
  const move = (dir: -1 | 1) => {
    const next = [...scenes]
    const j = at + dir
    if (at < 0 || j < 0 || j >= next.length) return
    ;[next[at], next[j]] = [next[j], next[at]]
    onChange(next)
  }
  const add = (kind: 'blocks' | 'custom') => {
    const id = newId()
    const scene: Scene =
      kind === 'blocks'
        ? {
            id,
            kind,
            caption: 'New scene',
            spoken: 'New scene',
            minSeconds: 4,
            gain: 0,
            sounds: [],
            transition: 'fade',
            voice: 'tts',
            blocks: [{ type: 'headline', text: 'New scene' }],
          }
        : {
            id,
            kind,
            caption: 'Custom scene',
            spoken: 'Custom scene',
            minSeconds: 4,
            gain: 0,
            sounds: [],
            transition: 'fade',
            voice: 'tts',
            html: '<h1 id="title">Hello</h1>',
            css: '#title { font-family: var(--display); font-size: calc(6 * var(--u)); color: var(--accent); margin: calc(8 * var(--u)) }',
            script:
              'export function draw(t, ctx) {\n  ctx.root.getElementById("title").style.opacity = Math.min(1, t / 0.6)\n}',
          }
    onChange([...scenes.slice(0, at + 1), scene, ...scenes.slice(at + 1)])
    props.onSelect(id)
  }
  return (
    <div role="group" aria-label="Scenes" className="flex items-center gap-0.5">
      <Button variant="ghost" size="sm" onClick={() => add('blocks')}>
        <IconPlus />
        Scene
      </Button>
      <Button variant="ghost" size="sm" onClick={() => add('custom')}>
        <IconCode />
        Custom scene
      </Button>
      <IconButton label="Move scene earlier" onClick={() => move(-1)} disabled={at <= 0}>
        <IconArrowLeft />
      </IconButton>
      <IconButton
        label="Move scene later"
        onClick={() => move(1)}
        disabled={at < 0 || at >= scenes.length - 1}
      >
        <IconArrowRight />
      </IconButton>
      <IconButton
        label="Duplicate scene"
        onClick={() => {
          const copy = { ...structuredClone(scenes[at]), id: newId() }
          onChange([...scenes.slice(0, at + 1), copy, ...scenes.slice(at + 1)])
          props.onSelect(copy.id)
        }}
      >
        <IconCopy />
      </IconButton>
      <IconButton
        label="Delete scene"
        className="text-destructive"
        disabled={scenes.length <= 1}
        onClick={() => {
          const next = scenes.filter((s) => s.id !== props.selected)
          onChange(next)
          props.onSelect(next[Math.max(0, at - 1)].id)
        }}
      >
        <IconTrash />
      </IconButton>
    </div>
  )
}

const LANGS = ['ts', 'js', 'py', 'c', 'java', 'sql', 'json', 'plain']

/** Lines in view: saves only a whole number in range, so a half-typed "2" of "20" isn't rejected. */
function RowsField(props: { id: string; value: number; onChange: (rows: number) => void }) {
  const [draft, setDraft] = useState(String(props.value))
  useEffect(() => setDraft(String(props.value)), [props.value])
  return (
    <Field id={props.id} label="Lines in view">
      <Input
        id={props.id}
        type="number"
        min={3}
        max={60}
        step={1}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          const rows = Number(e.target.value)
          if (Number.isInteger(rows) && rows >= 3 && rows <= 60) props.onChange(rows)
        }}
        onBlur={() => setDraft(String(props.value))}
      />
    </Field>
  )
}

const BLANK: { [T in Block['type']]: Extract<Block, { type: T }> } = {
  plugin: { type: 'plugin', use: '', props: {} },
  eyebrow: { type: 'eyebrow', text: 'Eyebrow' },
  headline: { type: 'headline', text: 'Headline', accent: '' },
  text: { type: 'text', text: 'Some text.' },
  code: { type: 'code', lang: 'ts', label: 'file.ts', source: 'const hello = "world"' },
  editor: {
    type: 'editor',
    file: 'main.py',
    lang: 'py',
    source: 'print("hello")',
    rows: 14,
    files: [],
    split: true,
  },
  array: {
    type: 'array',
    count: true,
    values: [3, 1, 2],
    steps: [{ do: 'swap', a: 0, b: 1, seconds: 0.6 }],
  },
  revise: {
    type: 'revise',
    file: 'main.ts',
    lang: 'ts',
    rows: 18,
    chapters: [],
    steps: [
      { source: 'let total = 0', card: { title: 'Before' }, seconds: 0.8 },
      { source: 'const total = 0', card: { title: 'It never changes' }, seconds: 0.8 },
    ],
  },
  run: {
    type: 'run',
    split: true,
    file: 'main.c',
    lang: 'c',
    source: 'int main(void) {\n  printf("hi\\n");\n}',
    rows: 14,
    panels: ['stack', 'output'],
    files: [],
    boxes: [],
    steps: [
      { line: 1, push: 'main', seconds: 0.6 },
      { line: 2, print: 'hi', seconds: 0.6 },
    ],
  },
  stack: {
    type: 'stack',
    steps: [{ do: 'push', name: 'main', vars: { n: 21 }, seconds: 0.6, frame: 0 }],
  },
  terminal: { type: 'terminal', label: 'terminal', source: '$ kick dev' },
  tree: { type: 'tree', lines: ['src/', '└ index.ts'] },
  stamp: { type: 'stamp', text: 'Shipped', tone: 'good' },
  cards: { type: 'cards', items: [{ title: 'Title', sub: 'detail' }] },
  chips: { type: 'chips', label: 'Works with', items: ['One', 'Two'] },
  icon: { type: 'icon', size: 8, items: [] },
  gif: { type: 'gif', path: 'media/animation.gif', size: 30, loop: true, speed: 1 },
  doodle: {
    type: 'doodle',
    viewBox: '0 0 1600 720',
    pen: true,
    wobble: true,
    reflow: true,
    strokes: [
      {
        d: 'M300 400 C500 150 900 650 1300 300',
        tone: 'fg',
        width: 6,
        seconds: 1.5,
        fillOpacity: 1,
      },
      { text: 'Your label', x: 300, y: 600, size: 72, tone: 'accent', seconds: 1 },
    ],
  },
  stage3d: {
    type: 'stage3d',
    camera: {
      view: 'isometric',
      position: [21, 21, 25],
      target: [0, 1, 0],
      size: 15,
      fov: 30,
      tallZoom: 1,
    },
    world: { light: 'day', background: '#9cc488', floor: '#93c07a', exposure: 1, shadowReach: 24 },
    actors: [
      {
        kind: 'person',
        id: 'amina',
        position: [-6, 0, 0],
        rotate: 0,
        tilt: 0,
        roll: 0,
        scale: 1.3,
        hidden: false,
        shirt: '#2c6fb0',
        trousers: '#20242e',
        skin: '#8d5a3b',
        hair: '#1c1412',
      },
      {
        kind: 'tree',
        id: 'tree',
        position: [4, 0, -3],
        rotate: 0,
        tilt: 0,
        roll: 0,
        scale: 1,
        hidden: false,
      },
    ],
    timeline: [
      { at: 0, actor: 'amina', seconds: 4, ease: 'linear', move: [2, 0, 1] },
      { at: 4, actor: 'amina', seconds: 0, ease: 'inout', clip: 'dance' },
    ],
    races: [],
  },
  end: {
    type: 'end',
    wordmark: 'Product',
    tagline: 'One line.',
    command: 'npm i product',
    url: 'example.com',
  },
}

/**
 * The typed text is kept as typed, because "0" has to stay on the way to "0.5".
 * Only a number above 0 is a length; an empty field goes back to the default.
 */
function TransitionSeconds(props: {
  id: string
  value: number | undefined
  placeholder: number
  onChange(seconds: number | undefined): void
}) {
  const [text, setText] = useState(props.value === undefined ? '' : String(props.value))
  // Another scene, an undo or a restore: show what's there now.
  useEffect(() => {
    const typed = Number(text) > 0 ? Math.min(5, Number(text)) : undefined
    if (typed !== props.value) setText(props.value === undefined ? '' : String(props.value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value])
  return (
    <Field id={props.id} label="Lasting (s)">
      <Input
        id={props.id}
        type="number"
        min={0.1}
        max={5}
        step={0.1}
        placeholder={String(props.placeholder)}
        value={text}
        onChange={(e) => {
          const next = e.target.value
          setText(next)
          const seconds = Number(next)
          if (!next.trim()) props.onChange(undefined)
          else if (seconds > 0) props.onChange(Math.min(5, seconds))
        }}
      />
    </Field>
  )
}

/** Opens the drawing board, and says what's in the drawing. */
function DoodleDraw(props: {
  block: Extract<Block, { type: 'doodle' }>
  project: Project
  onChange(block: Extract<Block, { type: 'doodle' }>): void
}) {
  const [open, setOpen] = useState(false)
  const { block } = props
  const tall = block.tall?.strokes.length ?? 0
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <IconPencil />
        Open drawing board
      </Button>
      <span className="text-xs text-muted-foreground">
        {block.strokes.length} wide, {tall} tall
      </span>
      {open && (
        <DoodleBoard
          block={block}
          project={props.project}
          onChange={props.onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}

/** Upload a picture into the project's media/ and point the block or scene at it. */
function MediaUpload(props: {
  id: string
  slug: string
  path: string | undefined
  accept: string
  label: string
  onPath(path: string): void
}) {
  const [error, setError] = useState('')
  const pick = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      const ext = (file.name.split('.').pop() ?? '').toLowerCase()
      if (!/^(gif|png|jpe?g|webp)$/.test(ext)) throw new Error('pick a GIF, PNG, JPEG or WebP file')
      const name = file.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-') || 'picture'
      const path = `media/${name}.${ext}`
      await api(`/api/v1/projects/${props.slug}/file?path=${encodeURIComponent(path)}`, {
        method: 'PUT',
        body: file,
        headers: { 'content-type': file.type || 'application/octet-stream' },
      })
      props.onPath(path)
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <Field id={`${props.id}-media`} label={`${props.label} (${props.path ?? 'none yet'})`}>
      <input
        id={`${props.id}-media`}
        type="file"
        accept={props.accept}
        className="w-full text-xs text-muted-foreground"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </Field>
  )
}

/** Search Iconify, download what's picked into the project, and name each icon. */
function IconPicker(props: {
  block: Extract<Block, { type: 'icon' }>
  id: string
  slug: string
  onItems(items: Extract<Block, { type: 'icon' }>['items']): void
}) {
  const { block, id, slug } = props
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<string[]>([])
  const [error, setError] = useState('')
  const attempt = async (fn: () => Promise<void>) => {
    setError('')
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const search = () =>
    attempt(async () => {
      const r = await api<{ icons: string[] }>(
        `/api/v1/projects/${slug}/icons?query=${encodeURIComponent(query)}`,
      )
      setFound(r.icons)
    })
  return (
    <div className="grid gap-2">
      {block.items.map((item, i) => (
        <div className="flex items-center gap-2" key={item.path}>
          <img src={fileUrl(slug, item.path)} alt="" className="size-7 shrink-0" />
          <Input
            aria-label={`Label for ${item.path}`}
            placeholder="Label (optional)"
            value={item.label ?? ''}
            onChange={(e) =>
              props.onItems(
                block.items.map((x, j) =>
                  j === i ? { ...x, label: e.target.value || undefined } : x,
                ),
              )
            }
          />
          <IconButton
            label={`Remove ${item.path}`}
            className="text-destructive"
            onClick={() => props.onItems(block.items.filter((_, j) => j !== i))}
          >
            <IconTrash />
          </IconButton>
        </div>
      ))}
      <Field id={`${id}-search`} label="Find an icon (vscode, typescript, postgres)">
        <div className="flex gap-2">
          <Input
            id={`${id}-search`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void search()
            }}
          />
          <Button variant="secondary" disabled={!query.trim()} onClick={() => void search()}>
            Search
          </Button>
        </div>
      </Field>
      {found.length > 0 && (
        <div className="grid grid-cols-6 gap-1">
          {found.map((name) => (
            <button
              key={name}
              type="button"
              title={name}
              aria-label={`Add ${name}`}
              className="grid place-items-center rounded-sm border bg-white p-1.5 hover:border-ring"
              onClick={() =>
                attempt(async () => {
                  const { path } = await api<{ path: string }>(`/api/v1/projects/${slug}/icons`, {
                    method: 'POST',
                    json: { name },
                  })
                  if (!block.items.some((x) => x.path === path)) {
                    props.onItems([...block.items, { path }])
                  }
                })
              }
            >
              <img
                src={`/api/v1/projects/${slug}/icons/preview?name=${encodeURIComponent(name)}`}
                alt=""
                loading="lazy"
                className="size-7"
              />
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Icons come from Iconify and are kept in media/icons/. Check a brand's own rules before using
        its logo.
      </p>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function BlockForm({
  block,
  id,
  slug,
  project,
  onChange,
}: {
  block: Block
  id: string
  slug: string
  project: Project
  onChange(b: Block): void
}) {
  const set = (patch: Record<string, unknown>) => onChange({ ...block, ...patch } as Block)
  const text = (key: string, label: string, multiline = false) => (
    <Field id={`${id}-${key}`} label={label}>
      {multiline ? (
        <Textarea
          id={`${id}-${key}`}
          rows={6}
          spellCheck={false}
          className="font-mono text-xs"
          value={String((block as Record<string, unknown>)[key] ?? '')}
          onChange={(e) => set({ [key]: e.target.value })}
        />
      ) : (
        <Input
          id={`${id}-${key}`}
          value={String((block as Record<string, unknown>)[key] ?? '')}
          onChange={(e) => set({ [key]: e.target.value })}
        />
      )}
    </Field>
  )
  const number = (key: 'at' | 'cps' | 'until', label: string) => (
    <Field id={`${id}-${key}`} label={label}>
      <Input
        id={`${id}-${key}`}
        type="number"
        min={0}
        step={0.1}
        value={(block as unknown as Record<string, number | undefined>)[key] ?? ''}
        onChange={(e) => set({ [key]: e.target.value === '' ? undefined : Number(e.target.value) })}
      />
    </Field>
  )
  const lines = (
    value: string[],
    to: (lines: string[]) => Record<string, unknown>,
    label: string,
  ) => (
    <Field id={`${id}-lines`} label={label}>
      <Textarea
        id={`${id}-lines`}
        rows={5}
        spellCheck={false}
        className="font-mono text-xs"
        value={value.join('\n')}
        onChange={(e) => set(to(e.target.value.split('\n')))}
      />
    </Field>
  )
  switch (block.type) {
    case 'eyebrow':
    case 'text':
      return (
        <>
          {text('text', 'Text')}
          {number('at', 'Appears at (s)')}
        </>
      )
    case 'headline':
      return (
        <>
          {text('text', 'Text')}
          {text('accent', 'Accent words')}
          {number('at', 'Appears at (s)')}
        </>
      )
    case 'code':
      return (
        <>
          {text('label', 'Label')}
          <Field id={`${id}-lang`} label="Language">
            <Select
              id={`${id}-lang`}
              value={block.lang}
              onChange={(e) => set({ lang: e.target.value })}
            >
              {LANGS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
          </Field>
          {text('source', 'Code', true)}
          <div className="flex gap-2">
            {number('at', 'Starts at (s)')}
            {number('cps', 'Characters / s')}
          </div>
        </>
      )
    case 'editor':
      return (
        <>
          {text('file', 'File name')}
          <Field id={`${id}-lang`} label="Language">
            <Select
              id={`${id}-lang`}
              value={block.lang}
              onChange={(e) => set({ lang: e.target.value })}
            >
              {LANGS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
          </Field>
          {text('source', 'Code', true)}
          <div className="flex gap-2">
            <RowsField id={`${id}-rows`} value={block.rows} onChange={(rows) => set({ rows })} />
            {number('at', 'Starts at (s)')}
            {number('cps', 'Characters / s')}
          </div>
        </>
      )
    case 'revise':
      return (
        <>
          {text('file', 'File name')}
          <Field id={`${id}-lang`} label="Language">
            <Select
              id={`${id}-lang`}
              value={block.lang}
              onChange={(e) => set({ lang: e.target.value })}
            >
              {LANGS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
          </Field>
          <JsonField
            id={`${id}-chapters`}
            label='Chapters, as JSON, like ["Problem", "Refactor"]'
            value={block.chapters}
            schema={ReviseChaptersSchema}
            onChange={(chapters) => set({ chapters })}
          />
          <JsonField
            id={`${id}-revise`}
            label="Steps, as JSON: each has the whole file as source"
            value={block.steps}
            schema={ReviseStepsSchema}
            onChange={(steps) => set({ steps })}
          />
          <div className="flex gap-2">
            <RowsField id={`${id}-rows`} value={block.rows} onChange={(rows) => set({ rows })} />
            {number('at', 'Starts at (s)')}
          </div>
        </>
      )
    case 'run':
      return (
        <>
          {text('file', 'File name')}
          <Field id={`${id}-lang`} label="Language">
            <Select
              id={`${id}-lang`}
              value={block.lang}
              onChange={(e) => set({ lang: e.target.value })}
            >
              {LANGS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
          </Field>
          {text('source', 'Code', true)}
          <JsonField
            id={`${id}-files`}
            label='More tabs, as JSON, like [{ "name": "sum.c", "source": "…" }]'
            value={block.files}
            schema={RunFilesSchema}
            onChange={(files) => set({ files })}
          />
          <JsonField
            id={`${id}-run`}
            label="Steps, as JSON"
            value={block.steps}
            schema={RunStepsSchema}
            onChange={(steps) => set({ steps })}
          />
          <div className="flex gap-2">
            <RowsField id={`${id}-rows`} value={block.rows} onChange={(rows) => set({ rows })} />
            {number('at', 'Starts at (s)')}
          </div>
        </>
      )
    case 'stack':
      return (
        <>
          <JsonField
            id={`${id}-stack`}
            label="Steps, as JSON"
            value={block.steps}
            schema={StackStepsSchema}
            onChange={(steps) => set({ steps })}
          />
          {number('at', 'Starts at (s)')}
        </>
      )
    case 'array':
      return (
        <>
          <JsonField
            id={`${id}-values`}
            label="Values, as JSON"
            value={block.values}
            schema={ArrayValuesSchema}
            onChange={(values) => set({ values })}
          />
          <JsonField
            id={`${id}-steps`}
            label="Steps, as JSON"
            value={block.steps}
            schema={ArrayStepsSchema}
            onChange={(steps) => set({ steps })}
          />
          {number('at', 'Starts at (s)')}
        </>
      )
    case 'terminal':
      return (
        <>
          {text('label', 'Label')}
          {text('source', 'Lines ($ prompt, ✗ fail, ✓ ok)', true)}
          <div className="flex gap-2">
            {number('at', 'Starts at (s)')}
            {number('cps', 'Characters / s')}
          </div>
        </>
      )
    case 'tree':
      return (
        <>
          {lines(block.lines, (l) => ({ lines: l }), 'Lines (end a folder with /)')}
          {number('at', 'Appears at (s)')}
        </>
      )
    case 'stamp':
      return (
        <>
          {text('text', 'Text')}
          <Field id={`${id}-tone`} label="Tone">
            <Select
              id={`${id}-tone`}
              value={block.tone}
              onChange={(e) => set({ tone: e.target.value })}
            >
              <option value="good">good</option>
              <option value="bad">bad</option>
            </Select>
          </Field>
          <div className="flex gap-2">
            {number('at', 'Appears at (s)')}
            {number('until', 'Gone at (s)')}
          </div>
        </>
      )
    case 'cards':
      return (
        <>
          {lines(
            block.items.map((c) => (c.sub ? `${c.title} | ${c.sub}` : c.title)),
            (l) => ({
              items: l
                .filter((x) => x.trim())
                .map((x) => {
                  const [title, sub] = x.split('|').map((p) => p.trim())
                  return sub ? { title, sub } : { title }
                }),
            }),
            'Cards (Title | detail, one per line)',
          )}
          {number('at', 'Appears at (s)')}
        </>
      )
    case 'chips':
      return (
        <>
          {text('label', 'Label')}
          {lines(
            block.items,
            (l) => ({ items: l.filter((x) => x.trim()) }),
            'Chips (one per line)',
          )}
          {number('at', 'Appears at (s)')}
        </>
      )
    case 'icon':
      return (
        <>
          <IconPicker block={block} id={id} slug={slug} onItems={(items) => set({ items })} />
          <div className="flex gap-2">
            <Field id={`${id}-size`} label="Size">
              <Input
                id={`${id}-size`}
                type="number"
                min={1}
                max={40}
                value={block.size}
                onChange={(e) => {
                  const size = Number(e.target.value)
                  if (size > 0 && size <= 40) set({ size })
                }}
              />
            </Field>
            {number('at', 'Appears at (s)')}
          </div>
        </>
      )
    case 'gif':
      return (
        <>
          <MediaUpload
            id={id}
            slug={slug}
            path={block.path}
            accept="image/gif"
            label="GIF"
            onPath={(path) => set({ path })}
          />
          {text('label', 'Label (optional)')}
          <div className="flex gap-2">
            <Field id={`${id}-size`} label="Size">
              <Input
                id={`${id}-size`}
                type="number"
                min={1}
                max={80}
                value={block.size}
                onChange={(e) => {
                  const size = Number(e.target.value)
                  if (size > 0 && size <= 80) set({ size })
                }}
              />
            </Field>
            <Field id={`${id}-speed`} label="Speed">
              <Input
                id={`${id}-speed`}
                type="number"
                min={0.1}
                max={10}
                step={0.1}
                value={block.speed}
                onChange={(e) => {
                  const speed = Number(e.target.value)
                  if (speed > 0 && speed <= 10) set({ speed })
                }}
              />
            </Field>
            <Field id={`${id}-loop`} label="Playback">
              <Select
                id={`${id}-loop`}
                value={block.loop ? 'loop' : 'once'}
                onChange={(e) => set({ loop: e.target.value === 'loop' })}
              >
                <option value="loop">loop</option>
                <option value="once">play once</option>
              </Select>
            </Field>
            {number('at', 'Appears at (s)')}
          </div>
        </>
      )
    case 'plugin': {
      // A block one of the project's own plugins draws. The plugin decides what
      // props mean, so they are JSON here: there is no schema on this side to
      // build a form from, and inventing fields would be guessing at them.
      const own = project.plugins ?? []
      return (
        <div className="grid gap-2.5">
          <Field id={`${id}-use`} label="Plugin">
            {own.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                This project carries no plugins. Add one under Project → Plugins first.
              </p>
            ) : (
              <Select
                id={`${id}-use`}
                value={block.use}
                onChange={(e) => set({ use: e.target.value })}
              >
                <option value="">Choose a plugin…</option>
                {own.map((p) => (
                  <option key={p.use} value={p.use}>
                    {p.use}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {block.use && !own.some((p) => p.use === block.use) && (
            <p className="text-xs text-destructive">
              This project has no plugin “{block.use}”, so the block won’t draw.
            </p>
          )}
          <JsonField
            id={`${id}-props`}
            label="Props: whatever this plugin reads"
            value={block.props}
            schema={PluginPropsSchema}
            empty={{}}
            onChange={(props) => set({ props })}
          />
          {number('at', 'Appears at (s)')}
        </div>
      )
    }
    case 'stage3d':
      return (
        <div className="grid gap-2.5">
          <JsonField
            id={`${id}-actors`}
            label="Actors: what's in the scene, with a kind, an id and a position"
            value={block.actors}
            schema={Stage3dActorsSchema}
            onChange={(actors) => set({ actors })}
          />
          <JsonField
            id={`${id}-timeline`}
            label="Timeline: at, actor, then what happens, like move, clip or open"
            value={block.timeline}
            schema={Stage3dTimelineSchema}
            onChange={(timeline) => set({ timeline })}
          />
          <JsonField
            id={`${id}-camera`}
            label='Camera: view, position, target, size — or "continue" to start where the last 3D scene ended'
            value={block.camera}
            schema={Stage3dCameraFieldSchema}
            onChange={(camera) => set({ camera })}
          />
          <JsonField
            id={`${id}-world`}
            label="World: light, background, floor"
            value={block.world}
            schema={Stage3dWorldSchema}
            onChange={(world) => set({ world })}
          />
          {number('at', 'Starts at (s)')}
        </div>
      )
    case 'doodle':
      return (
        <>
          <DoodleDraw block={block} project={project} onChange={(b) => set(b)} />
          <details className="grid gap-2.5">
            <summary className="cursor-pointer text-muted-foreground">Edit as JSON</summary>
            <div className="mt-2 grid gap-2.5">
              <JsonField
                id={`${id}-strokes`}
                label="Strokes: a path with d, or a label with text, x and y"
                value={block.strokes}
                schema={DoodleStrokesSchema}
                onChange={(strokes) => set({ strokes })}
              />
              <JsonField
                id={`${id}-tall`}
                label="Tall drawing for 9:16 (optional): { viewBox, strokes }"
                value={block.tall}
                schema={DoodleTallSchema.optional()}
                empty={undefined}
                onChange={(tall) => set({ tall })}
              />
            </div>
          </details>
          {number('at', 'Starts at (s)')}
        </>
      )
    case 'end':
      return (
        <>
          {text('wordmark', 'Wordmark')}
          {text('tagline', 'Tagline')}
          {text('command', 'Command')}
          {text('url', 'Address')}
          {number('at', 'Appears at (s)')}
        </>
      )
    default: {
      // A block a plugin registered. The built-ins above all have their own
      // form; this one has whatever its schema says, which is better than the
      // nothing that used to render here.
      //
      // `block` is `never` to the compiler, and the cast is the point: the cases
      // above cover every built-in type, so removing one still breaks the build.
      // A registered type widens the union when a project is parsed, not when
      // this file is compiled, so it can only arrive here untyped.
      const plugin = block as { type: string }
      const schema = blockDef(plugin.type)?.schema
      if (!schema)
        return (
          <p className="text-muted-foreground text-xs">
            Nothing here knows how to edit a “{plugin.type}” block.
          </p>
        )
      return (
        <SchemaForm
          schema={schema}
          value={block as unknown as Record<string, unknown>}
          onChange={set}
        />
      )
    }
  }
}

function BlockCard(props: { index: number; type: string; onRemove(): void; children: ReactNode }) {
  const sort = useSortable({ id: String(props.index) })
  return (
    <section
      ref={sort.setNodeRef}
      aria-label={props.type}
      className={cn(
        'grid gap-2.5 border-t bg-background pt-3',
        sort.isDragging && 'relative z-10 opacity-90',
      )}
      style={{ transform: CSS.Translate.toString(sort.transform), transition: sort.transition }}
    >
      <div className="flex items-center gap-0.5">
        <IconButton
          label="Drag to move block"
          ref={sort.setActivatorNodeRef}
          className="-ml-1.5 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
          {...sort.attributes}
          {...sort.listeners}
        >
          <IconGripVertical />
        </IconButton>
        <h2 className="mr-auto font-medium capitalize">{props.type}</h2>
        <IconButton label="Remove block" className="text-destructive" onClick={props.onRemove}>
          <IconTrash />
        </IconButton>
      </div>
      {props.children}
    </section>
  )
}

export function SceneForm({
  scene,
  slug,
  project,
  onChange,
}: {
  scene: Scene
  slug: string
  project: Project
  onChange(s: Scene): void
}) {
  const set = (patch: Partial<Scene>) => onChange({ ...scene, ...patch } as Scene)
  const id = `scene-${scene.id}`
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const moveBlock = ({ active, over }: DragEndEvent) => {
    if (scene.kind !== 'blocks' || !over || active.id === over.id) return
    set({ blocks: arrayMove(scene.blocks, Number(active.id), Number(over.id)) })
  }
  return (
    <section aria-label="Scene" className="grid gap-3">
      <Field id={`${id}-caption`} label="Caption (on screen)">
        <Input
          id={`${id}-caption`}
          value={scene.caption}
          onChange={(e) => set({ caption: e.target.value })}
        />
      </Field>
      <div className="flex gap-2">
        <Field id={`${id}-min`} label="At least (s)">
          <Input
            id={`${id}-min`}
            type="number"
            min={0}
            step={0.5}
            value={scene.minSeconds}
            onChange={(e) => set({ minSeconds: Number(e.target.value) })}
          />
        </Field>
        <Field id={`${id}-transition`} label="Transition in">
          <Select
            id={`${id}-transition`}
            value={scene.transition}
            onChange={(e) => set({ transition: e.target.value as Scene['transition'] })}
          >
            {TRANSITIONS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        {scene.transition !== 'cut' && (
          <TransitionSeconds
            id={`${id}-transition-seconds`}
            value={scene.transitionSeconds}
            placeholder={defaultSeconds(scene.transition)}
            onChange={(transitionSeconds) => set({ transitionSeconds })}
          />
        )}
      </div>

      {scene.kind === 'blocks' ? (
        <div className="grid gap-3">
          <DndContext
            id={`${id}-blocks`}
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={moveBlock}
          >
            <SortableContext
              items={scene.blocks.map((_, i) => String(i))}
              strategy={verticalListSortingStrategy}
            >
              {scene.blocks.map((block, i) => (
                <BlockCard
                  key={i}
                  index={i}
                  type={block.type}
                  onRemove={() => set({ blocks: scene.blocks.filter((_, j) => j !== i) })}
                >
                  <BlockForm
                    id={`${id}-b${i}`}
                    block={block}
                    slug={slug}
                    project={project}
                    onChange={(b) => set({ blocks: scene.blocks.map((x, j) => (j === i ? b : x)) })}
                  />
                </BlockCard>
              ))}
            </SortableContext>
          </DndContext>
          <div className="border-t pt-3">
            <Field id={`${id}-add`} label="Add a block">
              <Select
                id={`${id}-add`}
                value=""
                onChange={(e) =>
                  e.target.value &&
                  set({
                    blocks: [
                      ...scene.blocks,
                      structuredClone(BLANK[e.target.value as Block['type']]),
                    ],
                  })
                }
              >
                <option value="">Choose…</option>
                {Object.keys(BLANK).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-muted-foreground [&_code]:font-mono [&_code]:text-xs">
            <code>export function draw(t, ctx)</code> runs every frame. <code>t</code> is seconds
            into the scene; <code>ctx</code> has <code>root</code> (the scene's shadow root),{' '}
            <code>theme</code>, <code>format</code>, <code>width</code>, <code>height</code> and{' '}
            <code>length</code>. Draw everything from <code>t</code>; no timers. Sizes:{' '}
            <code>calc(N * var(--u))</code>.
          </p>
          {(['html', 'css', 'script'] as const).map((key) => (
            <Field key={key} id={`${id}-${key}`} label={key.toUpperCase()}>
              <Textarea
                id={`${id}-${key}`}
                rows={key === 'script' ? 10 : 5}
                spellCheck={false}
                className="font-mono text-xs"
                value={scene[key]}
                onChange={(e) => set({ [key]: e.target.value })}
              />
            </Field>
          ))}
        </div>
      )}
    </section>
  )
}
