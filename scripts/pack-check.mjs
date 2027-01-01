/**
 * Guard what `npm publish` would send.
 *
 * `package.json` carries a `files` allowlist, which is the only mechanism npm
 * honours on its own. A `.gitignore` entry is not enough: npm falls back to
 * `.gitignore` only when there is no allowlist, and it never reads a global
 * ignore file or `.git/info/exclude`, so a file can be invisible to `git
 * status` and still ship in the tarball.
 *
 *   node scripts/pack-check.mjs        # fail if the tarball holds anything it shouldn't
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OUT } from './pack-headless.mjs'

/** Nothing matching these may leave the machine. */
export const FORBIDDEN = [
  { pattern: /^projects\//, why: 'project content' },
  { pattern: /(^|\/)\.env($|\.)/, why: 'environment file' },
  { pattern: /^\.claude\//, why: 'local agent settings' },
  { pattern: /^\.mcp\.json$/, why: 'local MCP configuration' },
  { pattern: /^site\//, why: 'documentation source' },
  { pattern: /^\.github\//, why: 'repository workflows' },
  { pattern: /^db\/migrations\//, why: "the app's database migrations" },
  { pattern: /^formercial-audit\.md$/, why: 'internal audit' },
  { pattern: /(^|\/)\.DS_Store$/, why: 'macOS metadata' },
  { pattern: /\.(key|pem|p12|pfx)$/, why: 'key material' },
]

/** Every forbidden file in `files`, with the reason it is forbidden. */
export function offenders(files) {
  return files.flatMap((path) => {
    const hit = FORBIDDEN.find((f) => f.pattern.test(path))
    return hit ? [{ path, why: hit.why }] : []
  })
}

/** What `npm pack` would put in the tarball, as served paths. */
export function packedFiles(cwd = process.cwd()) {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd, encoding: 'utf8' })
  // npm 11 answers with an array; npm 12 with an object keyed by package name.
  const parsed = JSON.parse(out)
  const [pkg] = Array.isArray(parsed) ? parsed : Object.values(parsed)
  return pkg.files.map((f) => f.path)
}

/** What the published package must carry, and nothing less. */
export function missing(files, manifest) {
  const out = []
  for (const needed of ['headless/bin.js', 'render/player.js', 'package.json'])
    if (!files.includes(needed)) out.push(`${needed} is not in the tarball`)
  const deps = Object.keys(manifest.dependencies ?? {}).toSorted()
  if (deps.join(',') !== 'three,zod')
    out.push(`dependencies are ${deps.join(', ') || 'none'} — the renderer needs three and zod`)
  if (manifest.bin?.formercial !== 'headless/bin.js')
    out.push('bin.formercial is not headless/bin.js')
  return out
}

if (import.meta.filename === process.argv[1]) {
  // The published package is generated beside the repository, not out of it:
  // scripts/pack-headless.mjs says why. This checks what would actually ship.
  const cwd = process.argv[2] ?? OUT
  if (!existsSync(join(cwd, 'package.json'))) {
    console.error(`${cwd} is not built — run pnpm pack:headless first.`)
    process.exit(1)
  }
  const files = packedFiles(cwd)
  const manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
  const bad = offenders(files)
  const gaps = missing(files, manifest)
  if (bad.length) {
    console.error(`npm pack would publish ${bad.length} file(s) it must not:\n`)
    for (const { path, why } of bad) console.error(`  ${path}  — ${why}`)
  }
  for (const gap of gaps) console.error(`  ${gap}`)
  if (bad.length || gaps.length) {
    console.error('\nFix the generated package (scripts/pack-headless.mjs).')
    process.exit(1)
  }
  console.log(`npm pack: ${files.length} file(s), nothing forbidden, three and zod only.`)
}
