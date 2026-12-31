import assert from 'node:assert/strict'
import { test } from 'node:test'
import { offenders, packedFiles } from './pack-check.mjs'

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
  assert.deepEqual(bad.map((b) => b.path), [
    'projects/kickjs-db/project.json',
    '.env.example',
    '.claude/settings.local.json',
    '.mcp.json',
    'site/index.md',
    'formercial-audit.md',
  ])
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
