import type { Format, Project } from '@/core/project/project'
import type { Timeline } from '@/core/project/timeline'
import type { Check } from '@/core/voice/provider'

export interface RenderJob {
  slug: string
  format: Format
  fps: number
  /** Render only the first N seconds. */
  seconds?: number
  /**
   * Frames captured per delivered frame, averaged into it: a shutter.
   *
   * Every frame is a point sample at t = f/fps, so fast motion strobes rather
   * than blurring. Capturing N times as often and averaging each group gives
   * the frame a duration instead of an instant. Default 1, which captures and
   * delivers the same frames and costs nothing.
   *
   * The player needs no change for this, and that is not luck: a frame is a
   * pure function of its time, so asking for the times in between is free.
   */
  subframes?: number
  timeline: Timeline
  /** The render page for this project and format (it implements window.formercial). */
  renderUrl: string
  /** Music file, relative to the work folder. */
  /**
   * The music, as cues already placed on the timeline: each with the file to
   * read, where it starts and stops in seconds, and its own level and fades.
   */
  music?: {
    path: string
    volume: number
    duck: number
    from: number
    to: number
    fadeIn: number
    fadeOut: number
  }[]
  project: Project
}

export interface RenderProgress {
  phase: 'frames' | 'audio' | 'done'
  frame?: number
  frames?: number
}

/**
 * How a render runs. `dir` is a work folder holding the job's clips and music
 * at their project paths; the driver writes its MP4 and SRT there and returns
 * their paths relative to it.
 */
export interface RenderDriver {
  name: string
  check(): Promise<Check>
  /**
   * How this driver opens a page, when it opens one at all.
   *
   * A preview draws a frame through the same page the driver would, so it has
   * to open it the same way: a driver that needs GL flags to get a WebGL
   * context would otherwise render a 3D scene perfectly and preview it as an
   * error.
   */
  page?: { args?: string[]; env?: Record<string, string> }
  render(
    job: RenderJob,
    dir: string,
    progress: (p: RenderProgress) => void,
    /** Aborted when the server is stopping. A driver that ignores it holds up the shutdown. */
    signal?: AbortSignal,
  ): Promise<{ mp4: string; srt: string }>
}
