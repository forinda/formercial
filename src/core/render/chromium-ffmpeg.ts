// The built-in render drivers: Chromium draws each frame of the render page,
// ffmpeg encodes them and lays the voice and music under the picture.
// chromium-nvenc does the drawing and encoding on an NVIDIA GPU.
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { audioGraph } from '@/core/media/audio'
import { hasCommand, probeSeconds, run } from '@/core/media/media'
import { FORMATS } from '@/core/project/project'
import { toSrt } from '@/core/media/srt'
import { findChrome, launchChrome } from './cdp'
import type { RenderDriver } from './driver'
import { startEncoder } from './encoder'

// Local time, as 20261103-124301: Swedish dates are ISO-shaped.
const stamp = () => new Date().toLocaleString('sv-SE').replace(/[-:]/g, '').replace(' ', '-')

export type ChromiumDriverSetup = {
  name: string
  /** ffmpeg's video encoding arguments. */
  video: string[]
  chrome?: Parameters<typeof launchChrome>[0]
  /** What else the driver needs, beyond ffmpeg and Chromium. */
  needs?: () => Promise<string[]>
}

export const chromiumDriver = ({
  name: driverName,
  video,
  chrome,
  needs,
}: ChromiumDriverSetup): RenderDriver => ({
  name: driverName,

  async check() {
    const missing: string[] = []
    if (!(await hasCommand('ffmpeg'))) missing.push('ffmpeg')
    if (!(await hasCommand('ffprobe'))) missing.push('ffprobe')
    if (!findChrome())
      missing.push('chromium (set CHROME, or npx playwright install chromium-headless-shell)')
    if (needs && missing.length === 0) missing.push(...(await needs()))
    return { ok: missing.length === 0, missing }
  },

  async render(job, dir, progress, signal) {
    const [width, height] = FORMATS[job.format]
    const total = Math.min(job.timeline.total, job.seconds ?? Infinity)
    const frames = Math.round(total * job.fps)
    // Local time repeats when clocks go back, and two renders can share a second: never overwrite one.
    const base = `renders/${job.format.replace(':', 'x')}-${stamp()}`
    let name = base
    for (let n = 2; existsSync(join(dir, `${name}.mp4`)); n++) name = `${base}-${n}`
    await mkdir(join(dir, 'renders'), { recursive: true })
    const out = join(dir, `${name}.mp4`)

    // One ffmpeg, not two. The audio graph needs only the timeline, so every
    // input is known before the first frame is drawn and there is nothing to
    // wait for: the old shape wrote the picture to a temporary file, read every
    // byte back to mux the sound, and deleted it — twice the bytes and twice
    // the peak disk to produce a file that was thrown away.
    const clips = audioGraph(job.timeline).inputs
    const bed = job.music ? await bedPlan(join(dir, job.music.path), total) : undefined
    const graph = audioGraph(
      job.timeline,
      job.music && {
        input: clips.length + 1,
        volume: job.music.volume,
        duck: job.music.duck,
        copies: bed!.copies,
        overlap: bed!.overlap,
      },
    )
    const inputs: string[] = [
      // Local inputs only, so a crafted upload cannot make ffmpeg fetch
      // anything. "fd" is needed as well now: frames arrive on stdin, which
      // ffmpeg opens through that protocol and not through "pipe".
      '-protocol_whitelist',
      'file,pipe,fd',
      '-f',
      'image2pipe',
      '-framerate',
      String(job.fps),
      '-i',
      '-',
      ...clips.flatMap((c) => ['-i', join(dir, c)]),
    ]
    if (job.music) {
      const file = join(dir, job.music.path)
      // One input per crossfaded copy; the demuxer loop is the fallback only.
      if (bed!.copies > 1) for (let i = 0; i < bed!.copies; i++) inputs.push('-i', file)
      else if (bed!.loop) inputs.push('-stream_loop', '-1', '-i', file)
      else inputs.push('-i', file)
    }

    const page = await launchChrome(chrome)
    const encoder = startEncoder('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      ...inputs,
      // The picture's own chain joins the audio graph rather than going through
      // -vf, which would be a second filter path over the same output. swscale
      // defaults to BT.601 and every player assumes BT.709 at this size, so
      // without out_color_matrix the colour is quietly wrong in every frame.
      '-filter_complex',
      `${graph.filter};[0:v]scale=out_color_matrix=bt709:out_range=tv[vout]`,
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      ...video,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      // The graph already brings every source here; these keep the silent
      // anullsrc path and any future input to the same format.
      '-ar',
      '48000',
      '-ac',
      '2',
      '-t',
      String(total),
      // Without this the moov atom lands at the end, so a browser or a platform
      // preview has to fetch the whole file before it can start playing.
      '-movflags',
      '+faststart',
      out,
    ])

    // The frame loop checked the signal between frames, and nothing checked it
    // after: the sound and the moov atom are written while end() is awaited,
    // which on a long video is minutes during which a shutdown just waited.
    const stopEncoder = () => encoder.kill()
    signal?.addEventListener('abort', stopEncoder, { once: true })

    try {
      await page.send('Page.enable')
      await page.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await page.send('Page.navigate', { url: job.renderUrl })
      const evaluate = async <T>(expression: string): Promise<T> => {
        const r = await page.send<{
          result: { value: T }
          exceptionDetails?: { text: string; exception?: { description?: string } }
        }>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
        if (r.exceptionDetails) {
          throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
        }
        return r.result.value
      }
      // The page may still be loading: wait for its contract to appear.
      await evaluate(`new Promise((ok, fail) => { const s = Date.now(); (function poll() {
        if (window.formercial) return window.formercial.ready.then(ok, fail)
        if (Date.now() - s > 30000) return fail(new Error('render page never set window.formercial'))
        setTimeout(poll, 50) })() })`)

      for (let f = 0; f < frames; f++) {
        signal?.throwIfAborted()
        // One round trip, not two: drawing the frame and asking what went
        // wrong were separate evaluates, and at 30 fps for a minute that is
        // 1800 round trips spent on the asking alone.
        const errors = await evaluate<Record<string, string>>(
          `(window.formercial.frame(${f / job.fps}), window.formercial.errors())`,
        )
        {
          const [id, message] = Object.entries(errors)[0] ?? []
          if (id) throw new Error(`scene ${id}: ${message}`)
        }
        // PNG, not JPEG. Chromium's screenshot JPEG is 4:2:0 at every quality
        // setting, including 100, so a picture that is mostly text and one-pixel
        // hairlines went through two lossy generations before delivery. The
        // lossless capture is about a third slower per frame and the delivered
        // file comes out smaller, because x264 stops spending bits coding the
        // JPEG's own ringing. Delivery stays yuv420p: hardware decoders refuse
        // High 4:4:4, and a 4:4:4 master belongs in a driver of its own.
        const { data } = await page.send<{ data: string }>('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: true,
        })
        await encoder.write(Buffer.from(data, 'base64'))
        if (f % job.fps === 0) progress({ phase: 'frames', frame: f, frames })
      }
      // Still inside the try: the sound and the moov atom are written by this
      // same process, so a failure here must still kill it.
      progress({ phase: 'audio', frame: frames, frames })
      await encoder.end()
    } catch (err) {
      encoder.kill()
      throw err
    } finally {
      signal?.removeEventListener('abort', stopEncoder)
      page.close()
    }
    signal?.throwIfAborted()

    // Players auto-load a same-named .srt beside the video. With captions in the
    // picture that would show them twice, so the file goes where they don't look.
    const srt = job.project.captions ? `renders/srt/${basename(name)}.srt` : `${name}.srt`
    await mkdir(dirname(join(dir, srt)), { recursive: true })
    await writeFile(join(dir, srt), toSrt(job.project, job.timeline))
    progress({ phase: 'done', frame: frames, frames })
    return { mp4: `${name}.mp4`, srt }
  },
})

export const chromiumFfmpeg = chromiumDriver({
  name: 'chromium-ffmpeg',
  video: [
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'medium',
    '-crf',
    '18',
    // The conversion is done in the filtergraph; this is what writes the tags
    // into the bitstream, so a player knows it is BT.709 instead of guessing.
    // The plain -colorspace/-color_primaries form writes only two of the four
    // on ffmpeg 8, which is why the encoder's own parameters carry them.
    '-x264-params',
    'colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv',
  ],
})

export const chromiumNvenc = chromiumDriver({
  name: 'chromium-nvenc',
  video: [
    '-c:v',
    'h264_nvenc',
    '-preset',
    'p5',
    '-tune',
    'hq',
    '-rc',
    'vbr',
    '-cq',
    '19',
    '-b:v',
    '0',
    '-pix_fmt',
    'yuv420p',
    // NVENC takes no x264-params, so the same four tags are written onto the
    // encoded stream instead. There is no separate mux pass to put them on now.
    '-bsf:v',
    'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
  ],
  chrome: {
    args: [
      '--ignore-gpu-blocklist',
      '--enable-gpu-rasterization',
      '--use-gl=angle',
      '--use-angle=gl-egl',
    ],
    // On a laptop with two GPUs, Chromium would otherwise pick the other one.
    env: { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia' },
  },
  // ffmpeg lists h264_nvenc whether or not a GPU can run it, so encode a frame.
  needs: () =>
    run('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=256x256',
      '-frames:v',
      '1',
      '-c:v',
      'h264_nvenc',
      '-f',
      'null',
      '-',
    ]).then(
      () => [],
      () => ['NVENC (an NVIDIA GPU and driver, and ffmpeg built with h264_nvenc)'],
    ),
})

/** The most copies of a track worth crossfading before plain looping wins. */
const MAX_BED_COPIES = 12

/**
 * How to make a music bed last as long as the picture.
 *
 * A track that already outlasts it is used once. A shorter one is repeated as
 * crossfaded copies, each an input of its own, since `acrossfade` needs two
 * streams to overlap and the demuxer's `-stream_loop` only concatenates.
 *
 * ponytail: past MAX_BED_COPIES the input list is longer than the gain is worth
 * — a 15 s sample under a ten-minute lesson — so it falls back to the demuxer
 * loop and keeps the seam. A loop-designed sample is the usual case there, and
 * its seam is usually clean. Stitch one long bed up front if that stops holding.
 */
export async function bedPlan(
  file: string,
  total: number,
): Promise<{ copies: number; overlap: number; loop: boolean }> {
  const seconds = await probeSeconds(file)
  const overlap = Math.min(2, seconds / 4)
  if (seconds >= total || seconds <= overlap) return { copies: 1, overlap, loop: false }
  const copies = Math.ceil((total - overlap) / (seconds - overlap))
  if (copies > MAX_BED_COPIES) return { copies: 1, overlap, loop: true }
  return { copies, overlap, loop: false }
}
