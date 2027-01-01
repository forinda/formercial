// Render drivers and voice providers by name: the built-ins plus whatever
// src/formercial.config.ts adds.
import { checkApi, checkPluginId } from '@/core/plugin-id'
import { registerTransitions } from '@/player/transitions'
import transitions from '@/transitions.config'
import '@/actors.config'
import '@/blocks.config'
import '@/fonts.config'
import '@/presets.config'
import '@/themes.config'
import { edgeTts } from '@/core/voice/edge-tts'
import type { Aligner } from '@/core/voice/aligner'
import type { Check, VoiceProvider } from '@/core/voice/provider'
import { whisperAligner } from '@/core/voice/whisper-aligner'
import { chromiumFfmpeg, chromiumNvenc } from './chromium-ffmpeg'
import type { RenderDriver } from './driver'

export type FormercialConfig = {
  drivers?: RenderDriver[]
  voices?: VoiceProvider[]
  aligners?: Aligner[]
}

/**
 * A render driver of your own.
 *
 * `api` says which plugin API it was built against, and a mismatch is refused
 * here, at boot, rather than part-way through a render. The name needs a scope,
 * as every registered name does.
 */
export function defineDriver(spec: RenderDriver & { api: number }): RenderDriver {
  checkPluginId('render driver', spec.name)
  checkApi('render driver', spec.name, spec.api)
  return spec
}

/** A voice provider of your own; see defineDriver for `api` and the name. */
export function defineVoice(spec: VoiceProvider & { api: number }): VoiceProvider {
  checkPluginId('voice provider', spec.name)
  checkApi('voice provider', spec.name, spec.api)
  return spec
}

/**
 * An aligner of your own: word times for audio that already exists.
 *
 * Separate from a voice provider because the two share nothing but the word:
 * one speaks and reports when it spoke, the other listens to speech it did
 * not make. See defineDriver for `api` and the name.
 */
export function defineAligner(spec: Aligner & { api: number }): Aligner {
  checkPluginId('aligner', spec.name)
  checkApi('aligner', spec.name, spec.api)
  return spec
}

export type Registry = {
  drivers: Map<string, RenderDriver>
  voices: Map<string, VoiceProvider>
  aligners: Map<string, Aligner>
}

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
    aligners: byName('aligners', [whisperAligner, ...(config.aligners ?? [])]),
  }
}

export async function driverReport(reg: Registry): Promise<{ name: string; check: Check }[]> {
  return Promise.all(
    [...reg.drivers.values()].map(async (d) => ({ name: d.name, check: await d.check() })),
  )
}

/** The same, for voice providers. */
export async function voiceReport(reg: Registry): Promise<{ name: string; check: Check }[]> {
  return Promise.all(
    [...reg.voices.values()].map(async (v) => ({ name: v.name, check: await v.check() })),
  )
}

/** The same, for aligners. None installed is not a problem, only less accuracy. */
export async function alignerReport(reg: Registry): Promise<{ name: string; check: Check }[]> {
  return Promise.all(
    [...reg.aligners.values()].map(async (a) => ({ name: a.name, check: await a.check() })),
  )
}

/** The first aligner that can run here, or nothing. */
export async function firstAligner(reg: Registry): Promise<Aligner | undefined> {
  for (const aligner of reg.aligners.values()) if ((await aligner.check()).ok) return aligner
  return undefined
}
