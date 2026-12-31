import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publishedManifest } from './pack-headless.mjs'

const repo = {
  name: 'formercial',
  version: '0.7.0',
  license: 'MIT',
  engines: { node: '>=22.18' },
  private: true,
  dependencies: { three: '^0.188.0', zod: '^4.0.0', react: '^19.0.0', 'better-sqlite3': '^12.0.0' },
  devDependencies: { vite: '^8.0.0' },
  scripts: { dev: 'kick dev' },
}

test('publishes the renderer, not the app', () => {
  const m = publishedManifest(repo)
  assert.deepEqual(m.dependencies, { three: '^0.188.0', zod: '^4.0.0' })
  assert.deepEqual(m.bin, { formercial: 'headless/bin.js' })
  assert.equal(m.version, repo.version)
  assert.deepEqual(m.engines, repo.engines)
  // Not private: the repository is, this is what gets published.
  assert.equal(m.private, undefined)
  // None of the app's own wiring travels with it.
  assert.equal(m.scripts, undefined)
  assert.equal(m.devDependencies, undefined)
})
