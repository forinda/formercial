// A look at what a project draws, without rendering it.
//
// Every frame is a pure function of its time, so one moment can be drawn on
// its own — the same page the renderer drives, asked for one frame instead of
// all of them. Writing a scene and having no way to see it short of a full
// encode is how an agent ends up unable to tell a good scene from one where
// the text is clipped and the 3D canvas is a black rectangle.
import { Inject, Service } from '@forinda/kickjs'
import { FormercialSettings } from '@/core/settings'
import type { Registry } from '@/core/render/registry'
import { FORMATS, type Format } from '@/core/project/project'
import { resolveTimeline } from '@/core/project/timeline'
import { formatToken } from '@/core/render/render-project'
import { openRenderPage } from '@/core/render/render-page'
import { clipLengths } from '@/core/voice/voice-project'
import { sceneNeeds } from '@/player/player'
import type { Workspace } from '@/core/storage/workspace'
import { REGISTRY, WORKSPACE } from '../tokens'

/** Where previews are kept, beside the renders rather than among the sources. */
export const PREVIEW_DIR = 'previews'
/** The most frames one call will draw: a contact sheet, not a render. */
export const MOST_FRAMES = 12

export type PreviewRequest = {
  slug: string
  format: Format
  origin: string
  /** Seconds into the video. Ignored when `scene` is given. */
  at?: number
  /** A scene id: its middle is drawn, so the blocks have arrived. */
  scene?: string
  /** Several frames spread across the video, instead of one. */
  count?: number
}

export type PreviewShot = { at: number; path: string; scene?: string }

@Service()
export class PreviewFramesUseCase {
  constructor(
    @Inject(WORKSPACE) private readonly ws: Workspace,
    @Inject(REGISTRY) private readonly registry: Registry,
  ) {}

  async execute(
    req: PreviewRequest,
  ): Promise<{ frames: PreviewShot[]; problems: Record<string, string>; folder: string }> {
    const { project } = await this.ws.read(req.slug)
    const clips = await clipLengths(this.ws, req.slug, project)
    const timeline = resolveTimeline(project, clips, sceneNeeds, req.format)
    const times = momentsOf(req, timeline)
    const [width, height] = FORMATS[req.format]
    // Opened the way the driver that would render this opens it. The
    // configured driver may need GL flags to get a WebGL context, and without
    // them a 3D scene renders perfectly and previews as an error.
    const driver = this.registry.drivers.get(FormercialSettings.get().driver)
    const page = await openRenderPage({
      url: `${req.origin}/p/${req.slug}/render/${formatToken(req.format)}`,
      width,
      height,
      ...(driver?.page ? { chrome: driver.page } : {}),
    })
    const frames: PreviewShot[] = []
    const problems: Record<string, string> = {}
    try {
      for (const at of times) {
        const shot = await page.draw(at)
        // Reported rather than thrown: a scene that cannot load its logo
        // still draws, and the picture plus the reason is more use than an
        // error with no picture.
        Object.assign(problems, shot.errors)
        const path = `${PREVIEW_DIR}/${formatToken(req.format)}-${at.toFixed(2)}.png`
        await this.ws.putFile(req.slug, path, shot.png)
        const scene = timeline.scenes.find((s) => at >= s.start && at < s.start + s.length)
        frames.push({ at, path, ...(scene ? { scene: scene.id } : {}) })
      }
    } finally {
      page.close()
    }
    return { frames, problems, folder: this.ws.key(req.slug, PREVIEW_DIR) }
  }
}

/**
 * Which moments to draw.
 *
 * A scene is shown at its middle, where its blocks have arrived — its first
 * frame is the one thing in it nobody needs to see, since every scene starts
 * on a block or two mid-fade. A strip is spread across the whole video the
 * same way, inside the ends rather than on them.
 */
export function momentsOf(
  req: Pick<PreviewRequest, 'at' | 'scene' | 'count'>,
  timeline: { total: number; scenes: { id: string; start: number; length: number }[] },
): number[] {
  const count = Math.max(1, Math.min(MOST_FRAMES, Math.round(req.count ?? 1)))
  if (count > 1)
    return Array.from(
      { length: count },
      (_, i) => Math.round(((timeline.total * (i + 0.5)) / count) * 100) / 100,
    )
  if (req.scene) {
    const scene = timeline.scenes.find((s) => s.id === req.scene)
    if (scene) return [Math.round((scene.start + scene.length / 2) * 100) / 100]
  }
  const at = req.at ?? timeline.total / 2
  return [Math.max(0, Math.min(timeline.total, Math.round(at * 100) / 100))]
}
