// Render drivers and voice providers by name: the built-ins plus whatever
// src/formercial.config.ts adds.
import { registerTransitions } from '@/player/transitions'
import transitions from '@/transitions.config'
import '@/actors.config'
import '@/blocks.config'
import '@/fonts.config'
import '@/presets.config'
import { edgeTts } from '@/core/voice/edge-tts'
import type { Check, VoiceProvider } from '@/core/voice/provider'
import { chromiumFfmpeg, chromiumNvenc } from './chromium-ffmpeg'
import type { RenderDriver } from './driver'

export type FormercialConfig = { drivers?: RenderDriver[]; voices?: VoiceProvider[] }
export type Registry = { drivers: Map<string, RenderDriver>; voices: Map<string, VoiceProvider> }

export const defineConfig = (config: FormercialConfig): FormercialConfig => config

function byName<T extends { name: string }>(kind: string, items: T[]): Map<string, T> {
  const map = new Map<string, T>()
  for (const item of items) {
    if (map.has(item.name)) throw new Error(`two ${kind} are named "${item.name}"`)
    map.set(item.name, item)
  }
  return map
}

export function createRegistry(config: FormercialConfig): Registry {
  // So the schema accepts their names on this side too; the browser registers the
  // same list from src/client/main.tsx, where the effects are actually drawn.
  registerTransitions(transitions)
  return {
    drivers: byName('render drivers', [chromiumFfmpeg, chromiumNvenc, ...(config.drivers ?? [])]),
    voices: byName('voice providers', [edgeTts, ...(config.voices ?? [])]),
  }
}

export async function driverReport(reg: Registry): Promise<{ name: string; check: Check }[]> {
  return Promise.all(
    [...reg.drivers.values()].map(async (d) => ({ name: d.name, check: await d.check() })),
  )
}
