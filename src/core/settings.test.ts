import { describe, expect, test } from 'vitest'
import { FormercialSettings, checkFps } from './settings'

const load = (env: Record<string, string>) => FormercialSettings.load(env as NodeJS.ProcessEnv)

describe('FormercialSettings', () => {
  test('has defaults for everything', () => {
    expect(load({})).toMatchObject({
      projects: 'projects',
      voice: 'en-US-AvaNeural',
      fps: 30,
      driver: 'chromium-ffmpeg',
      render: false,
    })
  })

  test('reads FORMERCIAL_* variables', () => {
    const s = load({
      FORMERCIAL_PROJECTS: '/work/ads',
      FORMERCIAL_TRUST_FILE: '/work/trust.json',
      FORMERCIAL_VOICE: 'en-GB-SoniaNeural',
      FORMERCIAL_FPS: '24',
      FORMERCIAL_DRIVER: 'chromium-nvenc',
      FORMERCIAL_RENDER: 'true',
      FORMERCIAL_SUBFRAMES: '2',
    })
    expect(s).toEqual({
      projects: '/work/ads',
      trustFile: '/work/trust.json',
      voice: 'en-GB-SoniaNeural',
      fps: 24,
      driver: 'chromium-nvenc',
      render: true,
      subframes: 2,
    })
  })

  test('a bad frame rate names the variable', () => {
    expect(() => load({ FORMERCIAL_FPS: 'abc' })).toThrow(/FORMERCIAL_FPS/)
    expect(() => load({ FORMERCIAL_FPS: '500' })).toThrow(/FORMERCIAL_FPS/)
  })

  test('a shutter outside the range names the variable', () => {
    // Each step multiplies the capture time, so the ceiling is deliberate.
    expect(() => load({ FORMERCIAL_SUBFRAMES: '0' })).toThrow(/FORMERCIAL_SUBFRAMES/)
    expect(() => load({ FORMERCIAL_SUBFRAMES: '9' })).toThrow(/FORMERCIAL_SUBFRAMES/)
    expect(load({ FORMERCIAL_SUBFRAMES: '8' }).subframes).toBe(8)
  })

  test('lists its variables', () => {
    expect([...FormercialSettings.envNames].sort()).toEqual([
      'FORMERCIAL_DRIVER',
      'FORMERCIAL_FPS',
      'FORMERCIAL_HISTORY_FILE',
      'FORMERCIAL_PROJECTS',
      'FORMERCIAL_RENDER',
      'FORMERCIAL_SUBFRAMES',
      'FORMERCIAL_TRUST_FILE',
      'FORMERCIAL_VOICE',
    ])
  })
})

describe('checkFps', () => {
  test('accepts whole numbers from 1 to 60', () => {
    expect(checkFps('24')).toBe(24)
    expect(checkFps(60)).toBe(60)
  })
  test('refuses anything else', () => {
    for (const v of [0, 61, 2.5, 'x', 'NaN']) expect(() => checkFps(v)).toThrow(/1 to 60/)
  })
})
