// The built-in render drivers: Chromium draws each frame of the render page,
// ffmpeg encodes them and lays the voice and music under the picture.
// chromium-nvenc does the drawing and encoding on an NVIDIA GPU.
import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { audioGraph, type GraphBed } from '@/core/media/audio'
import { hasCommand, probeSeconds, run } from '@/core/media/media'
import { FORMATS } from '@/core/project/project'
import { toSrt } from '@/core/media/srt'
import { findChrome, launchChrome } from './cdp'
import type { RenderDriver } from './driver'
import { startEncoder, type Encoder } from './encoder'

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

/**
 * How many Chromiums draw a render at once.
 *
 * Page.captureScreenshot is 98.5 % of the frame loop — 72.9 ms of 74.3 ms at
 * 1080x1920 — and it is a round trip, so the way to go faster is more of them
 * at once rather than less work in each. Each one is a browser at full frame
 * size plus an encode, so this stays well under the core count; a laptop that
 * is also the machine someone is working on should not be given four.
 *
 * Segmenting is only sound because the page is a pure function of t: fitOnce
 * and fitScene measure the full content before they latch, so the latch does
 * not depend on which frame came first, and GIFs index by scene time. A
 * segment starting at t=20 draws exactly what frame 600 of a single pass does,
 * which the test beside this asserts frame by frame rather than assuming.
 */
export function segmentCount(frames: number, fps: number, cpus = availableParallelism()): number {
  const asked = Number(process.env.FORMERCIAL_RENDER_SEGMENTS)
  if (Number.isFinite(asked) && asked > 0) {
    // Asked for outright: honoured as given, short of one segment per frame.
    // The guard below is for the number nobody chose, not for this one.
    return Math.max(1, Math.min(Math.floor(asked), frames))
  }
  // Under two seconds of frames each, the browser launches cost more than the
  // parallelism returns.
  const worth = Math.floor(frames / (fps * 2))
  return Math.max(1, Math.min(Math.floor(cpus / 4), worth, MAX_SEGMENTS))
}

const MAX_SEGMENTS = 4

/** Delivery audio, the same whichever path wrote the picture. */
const AUDIO_OUT = [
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
]

/**
 * Without this the moov atom lands at the end, so a browser or a platform
 * preview has to fetch the whole file before it can start playing.
 */
const FASTSTART = ['-movflags', '+faststart']

/**
 * Draw frames [from, to) into an encoder, in one browser of its own.
 *
 * Shared by the single pass and by each segment of a parallel one, so the two
 * cannot drift into drawing frames differently.
 */
async function drawRange(opts: {
  chrome: ChromiumDriverSetup['chrome']
  url: string
  width: number
  height: number
  fps: number
  from: number
  to: number
  encoder: Encoder
  signal?: AbortSignal
  onFrame: (f: number) => void
}): Promise<void> {
  const page = await launchChrome(opts.chrome)
  try {
    await page.send('Page.enable')
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await page.send('Page.navigate', { url: opts.url })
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

    for (let f = opts.from; f < opts.to; f++) {
      opts.signal?.throwIfAborted()
      // One round trip, not two: drawing the frame and asking what went wrong
      // were separate evaluates, and at 30 fps for a minute that is 1800 round
      // trips spent on the asking alone.
      const errors = await evaluate<Record<string, string>>(
        `(window.formercial.frame(${f / opts.fps}), window.formercial.errors())`,
      )
      const [id, message] = Object.entries(errors)[0] ?? []
      if (id) throw new Error(`scene ${id}: ${message}`)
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
      await opts.encoder.write(Buffer.from(data, 'base64'))
      opts.onFrame(f)
    }
  } finally {
    page.close()
  }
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
    // The shutter: capture `sub` times per delivered frame and let ffmpeg
    // average each group back down. The page is sampled at the finer rate and
    // knows nothing about it, because a frame is a pure function of its time.
    const sub = Math.max(1, Math.round(job.subframes ?? 1))
    const rate = job.fps * sub
    // Whole groups only: a delivered frame is the average of its own `sub`
    // captures, so a part-group at the end would be averaged with nothing.
    const frames = Math.round(total * job.fps) * sub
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
    // Each cue is planned over its own span, not over the whole video: a
    // thirty-second sting under a ten-minute lesson needs one copy of itself,
    // not twenty.
    const cues: { plan: Awaited<ReturnType<typeof bedPlan>>; file: string }[] = []
    const beds: GraphBed[] = []
    let nextInput = clips.length + 1
    for (const cue of job.music ?? []) {
      const file = join(dir, cue.path)
      const plan = await bedPlan(file, cue.to - cue.from)
      cues.push({ plan, file })
      beds.push({
        input: nextInput,
        volume: cue.volume,
        duck: cue.duck,
        copies: plan.copies,
        overlap: plan.overlap,
        from: cue.from,
        to: cue.to,
        fadeIn: cue.fadeIn,
        fadeOut: cue.fadeOut,
      })
      nextInput += plan.copies > 1 ? plan.copies : 1
    }
    const graph = audioGraph(job.timeline, beds.length ? beds : undefined)
    // tmix averages the last `sub` captures at every capture, so a delivered
    // frame covers its whole interval instead of one instant of it.
    //
    // `select` and not `fps`: fps rounds a timestamp to the nearest output frame,
    // which for two captures a frame keeps capture 0, then 2, then 4 — each the
    // average of one group's last capture and the next group's first. Picking the
    // last capture of each group (n+1 divisible by sub) takes exactly the group
    // the frame is made of, and makes the seam between parallel segments
    // disappear too: a segment's own first group is complete by then, where its
    // first capture had nothing behind it to blend with.
    //
    // `setpts` spaces the kept frames at the delivered rate, and the `fps` after
    // it has nothing left to resample: it writes that rate into the stream, which
    // otherwise says the capture rate and makes a player show every frame twice.
    const shutter =
      sub > 1
        ? `tmix=frames=${sub},select=not(mod(n+1\\,${sub})),setpts=N/${job.fps}/TB,fps=${job.fps},`
        : ''
    const inputs: string[] = [
      // Local inputs only, so a crafted upload cannot make ffmpeg fetch
      // anything. "fd" is needed as well now: frames arrive on stdin, which
      // ffmpeg opens through that protocol and not through "pipe".
      '-protocol_whitelist',
      'file,pipe,fd',
      '-f',
      'image2pipe',
      '-framerate',
      String(rate),
      '-i',
      '-',
      ...clips.flatMap((c) => ['-i', join(dir, c)]),
    ]
    const musicInputs: string[] = []
    for (const { plan, file } of cues) {
      // One input per crossfaded copy; the demuxer loop is the fallback only.
      if (plan.copies > 1) for (let i = 0; i < plan.copies; i++) musicInputs.push('-i', file)
      else if (plan.loop) musicInputs.push('-stream_loop', '-1', '-i', file)
      else musicInputs.push('-i', file)
    }
    inputs.push(...musicInputs)

    const segments = segmentCount(frames, rate)
    let done = 0
    const onFrame = () => {
      done++
      if (done % job.fps === 0) progress({ phase: 'frames', frame: done, frames })
    }

    if (segments === 1) {
      const encoder = startEncoder('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        ...inputs,
        // The picture's own chain joins the audio graph rather than going
        // through -vf, which would be a second filter path over the same
        // output. swscale defaults to BT.601 and every player assumes BT.709
        // at this size, so without out_color_matrix the colour is quietly
        // wrong in every frame.
        '-filter_complex',
        `${graph.filter};[0:v]${shutter}scale=out_color_matrix=bt709:out_range=tv[vout]`,
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        ...video,
        ...AUDIO_OUT,
        '-t',
        String(total),
        ...FASTSTART,
        out,
      ])
      // The frame loop checks the signal between frames, and nothing checked
      // it after: the sound and the moov atom are written while end() is
      // awaited, which on a long video is minutes of a shutdown just waiting.
      const stopEncoder = () => encoder.kill()
      signal?.addEventListener('abort', stopEncoder, { once: true })
      try {
        await drawRange({
          chrome,
          url: job.renderUrl,
          width,
          height,
          fps: rate,
          from: 0,
          to: frames,
          encoder,
          signal,
          onFrame,
        })
        progress({ phase: 'audio', frame: frames, frames })
        await encoder.end()
      } catch (err) {
        encoder.kill()
        throw err
      } finally {
        signal?.removeEventListener('abort', stopEncoder)
      }
    } else {
      // Each segment is picture only and encoded identically, so the pieces
      // share SPS/PPS and concat can copy them rather than encode again. -g
      // and -sc_threshold pin the keyframes: without them a segment can open
      // on a frame the next one does not expect.
      // Every edge lands on a multiple of `sub`, so each segment holds whole
      // shutter groups. A segment ending mid-group would shift the decimation
      // phase of the next one and the seam would drift by a fraction of a frame.
      const edges = Array.from(
        { length: segments + 1 },
        (_, i) => Math.round((i * frames) / segments / sub) * sub,
      )
      const parts = edges.slice(0, -1).map((_, i) => join(dir, `${name}.part${i}.mp4`))
      const encoders = parts.map((part) =>
        startEncoder('ffmpeg', [
          '-y',
          '-loglevel',
          'error',
          '-protocol_whitelist',
          'file,pipe,fd',
          '-f',
          'image2pipe',
          '-framerate',
          String(rate),
          '-i',
          '-',
          '-vf',
          `${shutter}scale=out_color_matrix=bt709:out_range=tv`,
          ...video,
          '-g',
          String(job.fps),
          '-sc_threshold',
          '0',
          part,
        ]),
      )
      const stopAll = () => encoders.forEach((e) => e.kill())
      signal?.addEventListener('abort', stopAll, { once: true })
      try {
        await Promise.all(
          encoders.map(async (encoder, i) => {
            await drawRange({
              chrome,
              url: job.renderUrl,
              width,
              height,
              fps: rate,
              from: edges[i]!,
              to: edges[i + 1]!,
              encoder,
              signal,
              onFrame,
            })
            await encoder.end()
          }),
        )
      } catch (err) {
        stopAll()
        throw err
      } finally {
        signal?.removeEventListener('abort', stopAll)
      }

      // One mux: the pieces are concatenated by copying, and the sound goes
      // under them in the same invocation.
      progress({ phase: 'audio', frame: frames, frames })
      const list = join(dir, `${name}.parts.txt`)
      await writeFile(list, parts.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'))
      await run(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-protocol_whitelist',
          'file,pipe,fd',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          list,
          ...clips.flatMap((c) => ['-i', join(dir, c)]),
          ...musicInputs,
          '-filter_complex',
          graph.filter,
          '-map',
          '0:v',
          '-map',
          '[aout]',
          '-c:v',
          'copy',
          ...AUDIO_OUT,
          '-t',
          String(total),
          ...FASTSTART,
          out,
        ],
        signal,
      )
      await Promise.all([...parts, list].map((f) => rm(f, { force: true })))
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
