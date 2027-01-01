// @vitest-environment node
// What the render path is allowed to depend on.
//
// #169 publishes the headless renderer: project JSON in, MP4 out, with zod,
// three and node builtins. The seam already existed, and the way it is lost is
// one convenient import — the editor's history, a storage driver, a React
// component — added to a file the render path happens to go through. Walked
// here rather than trusted.
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../../..')
// `import type` is left out on purpose: a type is gone once the code is built,
// which is how a workspace can name a History it never carries.
// The lookbehind earns its keep: without it `from` inside a string matches, so
// `Pick<PlotSpec, 'from' | 'quantity'>` reads as an import of a package named
// " | " and the walk reports a dependency that does not exist.
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\s)[\s\S]*?(?<!['"\w.])from\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g

/** The file a specifier names, if it is one of ours. */
function fileOf(spec: string, from: string): string | undefined {
  const base = spec.startsWith('@/')
    ? join(ROOT, 'src', spec.slice(2))
    : spec.startsWith('.')
      ? resolve(dirname(from), spec)
      : undefined
  if (!base) return undefined
  for (const path of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')])
    if (isFile(path)) return path
  return undefined
}

const isFile = (path: string) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Every package the files reachable from `entries` import. */
function packagesFrom(entries: string[]): Map<string, string> {
  const seen = new Set<string>()
  const packages = new Map<string, string>()
  const queue = entries.map((e) => join(ROOT, 'src', e))
  while (queue.length) {
    const file = queue.pop()!
    if (seen.has(file) || !isFile(file)) continue
    seen.add(file)
    const source = readFileSync(file, 'utf8')
    for (const m of source.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2]!
      const ours = fileOf(spec, file)
      if (ours) queue.push(ours)
      else if (!spec.startsWith('node:') && !packages.has(spec))
        packages.set(spec, file.slice(ROOT.length + 1))
    }
  }
  return packages
}

// Everything a render goes through, from the page the driver opens to the
// workspace the frames and the MP4 are written back to.
const RENDER_PATH = [
  'render/page.ts',
  'render/serve.ts',
  'core/render/render-project.ts',
  'core/render/chromium-ffmpeg.ts',
  'core/storage/workspace.ts',
  'core/storage/workdir.ts',
  'core/voice/voice-project.ts',
  'player/player.ts',
]

describe('what a headless render depends on', () => {
  const found = packagesFrom(RENDER_PATH)

  // @forinda/kickjs itself is one import in core/settings.ts and #174's job;
  // the test below pins it so a second one cannot slip in beside it.
  test('no database, no storage driver, no Inertia, no React', () => {
    // better-sqlite3 is the only native dependency in the repo, and an npm
    // install of a native module on a clean machine is most of what goes wrong.
    for (const banned of [
      'better-sqlite3',
      '@forinda/kickjs-db',
      '@forinda/kickjs-db/sqlite',
      '@forinda/kickjs-storage',
      '@forinda/kickjs-storage/disk',
      '@forinda/kickjs-inertia',
      'react',
      '@/db/schema',
    ])
      expect([...found].filter(([p]) => p === banned)).toEqual([])
  })

  test('zod, three, and the one import #174 is about', () => {
    // three/addons/* ships inside three. @forinda/kickjs is core/settings.ts
    // reading the env schema, the single import #174 is there to remove —
    // named here so it cannot be joined by a second one unnoticed.
    const outside = [...found].filter(
      ([p]) => p !== 'zod' && p !== 'three' && !p.startsWith('three/addons/'),
    )
    expect(outside).toEqual([['@forinda/kickjs', 'src/core/settings.ts']])
  })
})
