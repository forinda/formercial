import { describe, expect, test } from 'vitest'
import { PLUGIN_API } from '@/core/plugin-id'
import type { VoiceProvider } from '@/core/voice/provider'
import type { RenderDriver } from './driver'
import { createRegistry, defineDriver, defineVoice } from './registry'

const ok = async () => ({ ok: true, missing: [] })

const driver = {
  name: 'myorg/gpu',
  api: PLUGIN_API,
  check: ok,
  render: (async () => {}) as unknown as RenderDriver['render'],
} as RenderDriver & { api: number }

const voice = {
  name: 'myorg/piper',
  api: PLUGIN_API,
  check: ok,
  speak: async () => ({}),
} as VoiceProvider & { api: number }

describe('a driver or voice a plugin contributes', () => {
  test('it joins the built-in ones, which keep their bare names', () => {
    const reg = createRegistry({ drivers: [defineDriver(driver)], voices: [defineVoice(voice)] })
    expect([...reg.drivers.keys()]).toContain('myorg/gpu')
    expect([...reg.drivers.keys()]).toContain('chromium-ffmpeg')
    expect([...reg.voices.keys()]).toEqual(expect.arrayContaining(['edge-tts', 'myorg/piper']))
  })

  test('a name without a scope, or a reserved one, is refused', () => {
    expect(() => defineDriver({ ...driver, name: 'gpu' })).toThrow('needs a scope')
    expect(() => defineVoice({ ...voice, name: 'formercial/piper' })).toThrow('reserved')
  })

  test('an API it was not built for is refused at boot, naming both versions', () => {
    // The point of the check: without it this fails part-way through a render,
    // with an error about a missing field rather than about the plugin's age.
    expect(() => defineDriver({ ...driver, api: PLUGIN_API - 1 })).toThrow(
      `built for formercial's plugin API ${PLUGIN_API - 1}, and this build speaks ${PLUGIN_API}: it needs updating`,
    )
    expect(() => defineVoice({ ...voice, api: PLUGIN_API + 1 })).toThrow(
      'this formercial needs updating',
    )
  })

  test('two of the same name are still refused', () => {
    expect(() =>
      createRegistry({ drivers: [defineDriver(driver), defineDriver({ ...driver })] }),
    ).toThrow('two render drivers are named "myorg/gpu"')
  })
})
