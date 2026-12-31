// One render of one format, used by the app's queue and by `kick formercial render`:
// voice (when a provider is given), resolve the timeline, copy the clips and
// music into a work folder, run the driver, and keep its MP4 and SRT.
import { sceneNeeds } from '@/player/player'
import { withPlacedSounds } from '@/player/stage3d/pan'
import { musicBeds } from '@/core/media/music'
import type { Format } from '@/core/project/project'
import { FormercialSettings } from '@/core/settings'
import { resolveTimeline } from '@/core/project/timeline'
import type { VoiceProvider } from '@/core/voice/provider'
import { clipLengths, voiceProject } from '@/core/voice/voice-project'
import { withWorkdir } from '@/core/storage/workdir'
import type { Workspace } from '@/core/storage/workspace'
import type { RenderDriver, RenderProgress } from './driver'

/** Formats appear in URLs and file names as 16x9, 9x16, 1x1. */
export const formatToken = (format: Format) => format.replace(':', 'x')

export async function renderProject(opts: {
  ws: Workspace
  slug: string
  format: Format
  driver: RenderDriver
  fps?: number
  seconds?: number
  /** The app's origin, e.g. http://127.0.0.1:3000 — the render page lives under it. */
  origin: string
  voice?: VoiceProvider
  onProgress?: (p: RenderProgress) => void
  signal?: AbortSignal
}): Promise<{ mp4: string; srt: string }> {
  const { ws, slug, format } = opts
  if (opts.voice) await voiceProject(ws, slug, opts.voice)
  opts.signal?.throwIfAborted()
  const { project } = await ws.read(slug)
  const clips = await clipLengths(ws, slug, project)
  const timeline = withPlacedSounds(
    project,
    resolveTimeline(project, clips, sceneNeeds, format),
    format,
  )
  // One copy of each file, however many times it is used: a sound played on
  // every cut would otherwise be staged once per cut.
  const inputs = [
    ...new Set(
      timeline.scenes.flatMap((s) => [
        ...(s.clip ? [s.clip.path] : []),
        ...(s.sounds ?? []).map((x) => x.file),
      ]),
    ),
  ]
  const beds = musicBeds(project.music, timeline)
  for (const bed of beds) inputs.push(bed.file)
  return withWorkdir(ws, slug, inputs, async (dir) => {
    const out = await opts.driver.render(
      {
        slug,
        format,
        fps: opts.fps ?? FormercialSettings.get().fps,
        subframes: FormercialSettings.get().subframes,
        seconds: opts.seconds,
        timeline,
        renderUrl: `${opts.origin}/p/${slug}/render/${formatToken(format)}`,
        music: beds.length
          ? beds.map((bed) => ({
              path: bed.file,
              volume: bed.volume,
              duck: bed.duck,
              from: bed.from,
              to: bed.to,
              fadeIn: bed.fadeIn,
              fadeOut: bed.fadeOut,
            }))
          : undefined,
        project,
      },
      dir,
      opts.onProgress ?? (() => {}),
      opts.signal,
    )
    return { result: out, outputs: [out.mp4, out.srt] }
  })
}
