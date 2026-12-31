/**
 * Build the package that gets published, beside the repository rather than out
 * of it.
 *
 * The repository is an app: 37 dependencies, an editor, a database, the docs.
 * What is published is the renderer — project JSON in, MP4 out — and it needs
 * zod and three. Those two lists cannot both live in one package.json, so this
 * writes the published one: name, version and licence from the repository's,
 * a bin, and exactly the two dependencies.
 *
 *   node scripts/pack-headless.mjs     # → dist/package, ready for npm publish
 *
 * Generating it rather than pruning the repository's also means the app keeps
 * every dependency it needs at runtime, including when something installs
 * without devDependencies.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export const OUT = 'dist/package'

/** What the published package.json says, given the repository's. */
export function publishedManifest(repo) {
  return {
    name: repo.name,
    version: repo.version,
    description: 'Render a project folder to MP4: the headless half of formercial.',
    license: repo.license,
    author: repo.author,
    repository: repo.repository,
    homepage: repo.homepage,
    keywords: ['video', 'render', 'mp4', 'ffmpeg', 'three', 'commercial', 'headless'],
    type: 'module',
    engines: repo.engines,
    bin: { formercial: 'headless/bin.js' },
    // The renderer's whole dependency list. Everything else in the repository
    // belongs to the app, and headless.test.ts fails if that stops being true.
    dependencies: { three: repo.dependencies.three, zod: repo.dependencies.zod },
    files: ['headless', 'render', 'README.md', 'LICENSE', 'NOTICE'],
  }
}

/** Source maps are a quarter of the tarball and help nobody reading it. */
const withoutMaps = (src) => !src.endsWith('.map')

export function packHeadless(root = process.cwd()) {
  const repo = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const out = join(root, OUT)
  for (const needed of ['dist/headless/bin.js', 'dist/render/player.js'])
    if (!existsSync(join(root, needed)))
      throw new Error(`${needed} is not built — run pnpm build:headless first`)

  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  cpSync(join(root, 'dist/headless'), join(out, 'headless'), {
    recursive: true,
    filter: withoutMaps,
  })
  cpSync(join(root, 'dist/render'), join(out, 'render'), { recursive: true, filter: withoutMaps })
  for (const file of ['README.md', 'LICENSE', 'NOTICE'])
    if (existsSync(join(root, file))) cpSync(join(root, file), join(out, file))
  const manifest = publishedManifest(repo)
  writeFileSync(join(out, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return { out, manifest }
}

if (import.meta.filename === process.argv[1]) {
  const { out, manifest } = packHeadless()
  console.log(`${manifest.name}@${manifest.version} → ${out}`)
}
