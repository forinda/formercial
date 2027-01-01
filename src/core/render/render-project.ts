// One render of one format, used by the app's queue and by `kick formercial render`:
// voice (when a provider is given), resolve the timeline, copy the clips and
// music into a work folder, run the driver, and keep its MP4 and SRT.
import { sceneNeeds } from '@/player/player'
import { sfxPath, sfxWav } from '@/core/media/sfx'
import { sfxFilesFor, withTransitionSfx } from '@/core/media/transition-sfx'
import { typingFilesFor, withTypingSfx } from '@/core/media/typing'
import type { WorkFile } from '@/core/storage/workdir'
import { withPlacedSounds } from '@/player/stage3d/pan'
import { musicBeds } from '@/core/media/music'
import type { Format } from '@/core/project/project'
import { FormercialSettings } from '@/core/settings'
import { resolveTimeline } from '@/core/project/timeline'
import type { Aligner } from '@/core/voice/aligner'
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
  /** Word times for recordings, when one can run here. */
  aligner?: Aligner
  onProgress?: (p: RenderProgress) => void
  signal?: AbortSignal
}): Promise<{ mp4: string; srt: string }> {
  const { ws, slug, format } = opts
  // An aligner needs no voice provider: a recording is already recorded, and
  // its words are wanted whether or not this machine can also speak.
  if (opts.voice || opts.aligner)
    await voiceProject(ws, slug, opts.voice, { aligner: opts.aligner })
  opts.signal?.throwIfAborted()
  const { project } = await ws.read(slug)
  const clips = await clipLengths(ws, slug, project)
  // Order matters both ways round. withPlacedSounds rebuilds a scene's sounds
  // from the scene itself, so anything added before it is thrown away; and a
  // transition sound belongs in the middle whatever the stage is doing, so it
  // would not want that panning even if it survived.
  // Typing goes on after the transitions, for the same reason they go on after
  // `withPlacedSounds`: that pass rebuilds a scene's sounds from the scene, so
  // anything added before it is discarded. The keys are a flat sound in the
  // middle like a whoosh, not something the 3D stage should pan.
  const timeline = withTypingSfx(
    project,
    withTransitionSfx(
      project,
      withPlacedSounds(project, resolveTimeline(project, clips, sceneNeeds, format), format),
    ),
    format,
  )
  // One copy of each file, however many times it is used: a sound played on
  // every cut would otherwise be staged once per cut.
  //
  // The default sounds are synthesised rather than stored, so they are staged
  // with their bytes instead of read from the project: a project that has never
  // been edited still has them, and the project folder stays as its author left
  // it.
  const made = [
    ...sfxFilesFor(timeline).map((name) => ({ path: sfxPath(name), bytes: sfxWav(name) })),
    // Built from the block's own source, so unlike the transition sounds there
    // is no fixed set of them: the path is a hash of the source and the speed.
    ...typingFilesFor(project, format),
  ]
  const stored = new Set(made.map((f) => f.path))
  const inputs: WorkFile[] = [
    ...new Set(
      timeline.scenes.flatMap((s) => [
        ...(s.clip ? [s.clip.path] : []),
        ...(s.sounds ?? []).map((x) => x.file),
      ]),
    ),
  ].filter((path) => !stored.has(path))
  inputs.push(...made)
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
