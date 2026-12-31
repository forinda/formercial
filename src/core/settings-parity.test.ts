// The two readings of one schema, held to the same answers.
//
// core/settings.ts reads FORMERCIAL_* from the environment itself, so the
// headless renderer carries no framework; src/config/settings.ts declares the
// same schema to kickjs, so startup validation and `kick env example` are
// unchanged. If the hand-written reading ever drifts from the framework's,
// this is the test that says so.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { FormercialSettings } from './settings'
import { FormercialEnv } from '@/config/settings'

const CASES: Record<string, string>[] = [
  {},
  { FORMERCIAL_PROJECTS: '/work/ads' },
  {
    FORMERCIAL_PROJECTS: '/work/ads',
    FORMERCIAL_TRUST_FILE: '/work/trust.json',
    FORMERCIAL_HISTORY_FILE: '/work/history.db',
    FORMERCIAL_VOICE: 'en-GB-RyanNeural',
    FORMERCIAL_FPS: '24',
    FORMERCIAL_SUBFRAMES: '4',
    FORMERCIAL_DRIVER: 'chromium-ffmpeg',
    FORMERCIAL_RENDER: '1',
  },
  { FORMERCIAL_RENDER: 'false' },
  { FORMERCIAL_FPS: '60', FORMERCIAL_SUBFRAMES: '8' },
]

const BAD: Record<string, string>[] = [
  { FORMERCIAL_FPS: '0' },
  { FORMERCIAL_FPS: '61' },
  { FORMERCIAL_FPS: 'fast' },
  { FORMERCIAL_SUBFRAMES: '9' },
  { FORMERCIAL_PROJECTS: '' },
]

describe('reading the settings without the framework', () => {
  test('the same values the framework reads', () => {
    for (const env of CASES)
      expect(FormercialSettings.load(env as NodeJS.ProcessEnv), JSON.stringify(env)).toEqual(
        FormercialEnv.load(env as NodeJS.ProcessEnv),
      )
  })

  test('and the same refusals', () => {
    for (const env of BAD) {
      expect(() => FormercialSettings.load(env as NodeJS.ProcessEnv), JSON.stringify(env)).toThrow()
      expect(() => FormercialEnv.load(env as NodeJS.ProcessEnv), JSON.stringify(env)).toThrow()
    }
  })

  test('the same variable names, so .env.example still matches', () => {
    expect([...FormercialSettings.envNames].sort()).toEqual([...FormercialEnv.envNames].sort())
  })

  test('a value given as a file, which is how a secret arrives', () => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-env-'))
    const file = join(dir, 'projects')
    writeFileSync(file, '/work/from-a-file\n')
    const env = { FORMERCIAL_PROJECTS_FILE: file } as unknown as NodeJS.ProcessEnv
    expect(FormercialSettings.load(env).projects).toBe('/work/from-a-file')
    expect(FormercialSettings.load(env)).toEqual(FormercialEnv.load(env))
  })
})
