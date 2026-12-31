import assert from 'node:assert/strict'
import { test } from 'node:test'
import { missing, offenders, packedFiles } from './pack-check.mjs'

test('names every forbidden file, and why', () => {
  const bad = offenders([
    'dist/headless/cli.js',
    'projects/kickjs-db/project.json',
    '.env.example',
    '.claude/settings.local.json',
    '.mcp.json',
    'site/index.md',
    'formercial-audit.md',
    'README.md',
  ])
  assert.deepEqual(
    bad.map((b) => b.path),
    [
      'projects/kickjs-db/project.json',
      '.env.example',
      '.claude/settings.local.json',
      '.mcp.json',
      'site/index.md',
      'formercial-audit.md',
    ],
  )
  assert.equal(bad[0].why, 'project content')
})

test('passes a headless tarball', () => {
  assert.deepEqual(
    offenders(['package.json', 'README.md', 'LICENSE', 'NOTICE', 'dist/render/index.html']),
    [],
  )
})

test('an env file is caught wherever it sits, but .env.example in a name is not a false positive', () => {
  assert.equal(offenders(['src/environment.ts', 'src/env.ts']).length, 0)
  assert.equal(offenders(['.env', '.env.test', 'config/.env.production']).length, 3)
})

test('what npm pack would actually publish is clean', () => {
  assert.deepEqual(offenders(packedFiles()), [])
})

test('names what the published package must carry', () => {
  const ok = ['package.json', 'headless/bin.js', 'render/player.js', 'README.md']
  const manifest = {
    dependencies: { three: '^0.188.0', zod: '^4.0.0' },
    bin: { formercial: 'headless/bin.js' },
  }
  assert.deepEqual(missing(ok, manifest), [])

  // The whole point of generating the manifest: an app dependency that creeps
  // into it would be installed by everyone who installs the renderer.
  const creep = missing(ok, {
    ...manifest,
    dependencies: { ...manifest.dependencies, react: '^19' },
  })
  assert.equal(creep.length, 1)
  assert.match(creep[0], /three and zod/)

  // And a tarball built before the bin was.
  assert.match(
    missing(['package.json'], manifest).join('\n'),
    /headless\/bin\.js is not in the tarball/,
  )
})
