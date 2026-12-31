import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { memoryStorage } from '@forinda/kickjs-storage'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { parseProject, starterProject } from '@/core/project/project'
import { resolveTimeline } from '@/core/project/timeline'
import { withWorkdir } from '@/core/storage/workdir'
import { createWorkspace } from '@/core/storage/workspace'
import { hasCommand } from '@/core/media/media'
import { bedPlan, chromiumFfmpeg, chromiumNvenc } from './chromium-ffmpeg'
import type { RenderJob } from './driver'

// A page implementing the render contract: colour from t, and an error once
// scene b starts when the URL asks for one.
const PAGE = `<!doctype html><body style="margin:0"><div id="n" style="font:40px sans-serif;color:#fff">0</div><script>
const fail = location.search.includes('fail')
const solid = location.search.includes('solid')
const strobe = location.search.includes('strobe')
let t = 0
window.formercial = {
  ready: document.fonts.ready.then(() => {}),
  frame(x) { t = x; document.body.style.background = strobe ? (Math.floor(x * 20) % 2 ? '#fff' : '#000') : solid ? '#0d2226' : 'hsl(' + Math.round(x * 90) + ',60%,40%)'; n.textContent = solid || strobe ? '' : x.toFixed(2) },
  errors() { return fail && t >= 1 ? { b: 'boom' } : {} },
}
</script></body>`

const project = parseProject({
  ...starterProject('R'),
  scenes: [
    { id: 'a', kind: 'blocks', blocks: [], caption: 'A', minSeconds: 1 },
    { id: 'b', kind: 'blocks', blocks: [], caption: 'B', minSeconds: 1 },
  ],
})

let server: Server
let base = ''
let ready = false

beforeAll(async () => {
  ready = (await chromiumFfmpeg.check()).ok
  server = createServer((_req, res) =>
    res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE),
  )
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
})
afterAll(() => server?.close())

function job(dir: string, url: string): RenderJob {
  mkdirSync(join(dir, 'voice'), { recursive: true })
  for (const id of ['a', 'b']) {
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:d=0.5',
      join(dir, `voice/${id}.mp3`),
    ])
  }
  const timeline = resolveTimeline(
    project,
    { a: { path: 'voice/a.mp3', seconds: 0.5 }, b: { path: 'voice/b.mp3', seconds: 0.5 } },
    () => 0,
  )
  return { slug: 'demo', format: '9:16', fps: 10, timeline, renderUrl: url, project }
}

describe('chromium-ffmpeg', () => {
  test("renders an mp4 of the timeline's size and length", async (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    const j = job(dir, base)
    const out = await chromiumFfmpeg.render(j, dir, () => {})
    const probe = (entries: string) =>
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        entries,
        '-of',
        'csv=p=0',
        join(dir, out.mp4),
      ])
        .toString()
        .trim()
    expect(probe('stream=width,height')).toMatch(/^1080,1920/)
    const duration = Number(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        join(dir, out.mp4),
      ]).toString(),
    )
    expect(Math.abs(duration - j.timeline.total)).toBeLessThan(0.15)
    expect(existsSync(join(dir, out.srt))).toBe(true)

    // Tagged BT.709, and carrying all four. swscale converts RGB to YUV with a
    // BT.601 matrix by default and writes nothing, while a player at this size
    // assumes 709: untagged means every frame is slightly the wrong colour.
    // ffprobe prints these in its own order, so sort rather than depend on it.
    expect(
      probe('stream=color_primaries,color_transfer,color_space,color_range').split(',').sort(),
    ).toEqual(['bt709', 'bt709', 'bt709', 'tv'])

    // One pass: the picture is never written to a file of its own and read back
    // to have sound put under it.
    expect(existsSync(join(dir, out.mp4.replace(/\.mp4$/, '.picture.mp4')))).toBe(false)

    // faststart: the moov atom is ahead of the media, so a browser or a
    // platform preview can start playing without fetching the whole file.
    const head = readFileSync(join(dir, out.mp4)).subarray(0, 4096).toString('latin1')
    expect(head.indexOf('moov')).toBeGreaterThan(-1)
    expect(head.indexOf('moov')).toBeLessThan(
      head.indexOf('mdat') === -1 ? 4096 : head.indexOf('mdat'),
    )
  }, 60_000)

  test('a segmented render draws the same picture as a serial one', async (ctx) => {
    if (!ready) return ctx.skip()
    // The whole premise of splitting the work is that the page is a pure
    // function of t: fitOnce and fitScene measure the full content before they
    // latch, so a segment starting at t=20 must draw what frame 600 of one
    // pass draws. Asserted rather than assumed — if it is false the seam is a
    // visible jump and nothing else here would catch it.
    //
    // Compared with SSIM, not by hashing: these are two separate encodes of
    // the same pictures, so the bytes differ by rate-control noise however
    // identical the frames going in were. A seam, or a block that latched to
    // a different size in a later segment, moves SSIM far more than that.
    const serialDir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    process.env.FORMERCIAL_RENDER_SEGMENTS = '1'
    const serial = await chromiumFfmpeg.render(job(serialDir, base), serialDir, () => {})

    const splitDir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    process.env.FORMERCIAL_RENDER_SEGMENTS = '2'
    let split
    try {
      split = await chromiumFfmpeg.render(job(splitDir, base), splitDir, () => {})
    } finally {
      delete process.env.FORMERCIAL_RENDER_SEGMENTS
    }

    // ffmpeg reports SSIM on stderr, so spawnSync rather than execFileSync,
    // whose return value is stdout and would be empty here.
    const log = spawnSync(
      'ffmpeg',
      [
        '-v',
        'info',
        '-i',
        join(serialDir, serial.mp4),
        '-i',
        join(splitDir, split.mp4),
        '-lavfi',
        '[0:v][1:v]ssim',
        '-f',
        'null',
        '-',
      ],
      { encoding: 'utf8' },
    ).stderr
    const all = Number(/SSIM .*All:([0-9.]+)/.exec(log)?.[1])
    expect(all, `ssim ${all}, from: ${log.trim().split('\n').at(-1)}`).toBeGreaterThan(0.99)

    // And the pieces are cleaned up, not left beside the delivered file.
    expect(readdirSync(join(splitDir, 'renders')).filter((f) => /part/.test(f))).toEqual([])
  }, 120_000)

  test('the shutter averages what happens between delivered frames', async (ctx) => {
    if (!ready) return ctx.skip()
    // The page strobes black and white 20 times a second. At 10 fps every
    // delivered frame samples the same phase of it, so without a shutter the
    // video is black throughout: the strobe is invisible, which is what
    // strobing means. Capturing twice per frame and averaging makes every
    // frame grey.
    //
    // Per frame, not averaged over the video: a mean cannot tell a grey frame
    // from a black one next to a white one, and the first version of this test
    // passed with the filter taken out for exactly that reason.
    const frames = async (sub: number) => {
      const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
      const out = await chromiumFfmpeg.render(
        { ...job(dir, `${base}?strobe=1`), subframes: sub },
        dir,
        () => {},
      )
      const raw = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        join(dir, out.mp4),
        '-vf',
        'crop=2:2:400:900',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'gray',
        '-',
      ])
      // Four pixels a frame. tmix's first output comes before its window has
      // filled, so the opening frame is unblended whatever the shutter is —
      // one frame of a render, and the price of not buffering ahead of it.
      return Array.from({ length: Math.floor(raw.length / 4) }, (_, i) =>
        Math.round(raw.subarray(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0) / 4),
      ).slice(1)
    }

    const off = await frames(1)
    expect(Math.max(...off), `no shutter should stay black, read ${off.join()}`).toBeLessThan(24)

    const on = await frames(2)
    expect(Math.min(...on), `every frame should be grey, read ${on.join()}`).toBeGreaterThan(100)
    expect(Math.max(...on), `every frame should be grey, read ${on.join()}`).toBeLessThan(160)
    // And the delivered rate is the one asked for: the extra captures are
    // averaged away, not left in the file as twice the frames.
    expect(on.length).toBe(off.length)
  }, 180_000)

  test('the picture is converted with the matrix it is tagged with', async (ctx) => {
    if (!ready) return ctx.skip()
    // Tagging alone is not the fix and this is what tells them apart: a stream
    // converted with swscale's BT.601 default but labelled BT.709 passes every
    // check on its tags and is still the wrong colour — now confidently so.
    // So read a pixel back the way a player would, through the tags.
    const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    const out = await chromiumFfmpeg.render(job(dir, `${base}?solid=1`), dir, () => {})
    const rgb = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      join(dir, out.mp4),
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-vf',
      'crop=2:2:400:900',
      '-',
    ])
    const [r, g, b] = [rgb[0]!, rgb[1]!, rgb[2]!]
    // #0d2226 is (13,34,38). Converted as 601 and read back as 709 it lands
    // near (9,30,39) — several units out on red, which is what the audit saw.
    for (const [name, got, want] of [
      ['red', r, 0x0d],
      ['green', g, 0x22],
      ['blue', b, 0x26],
    ] as const) {
      expect(Math.abs(got - want), `${name}: ${r},${g},${b}`).toBeLessThanOrEqual(2)
    }
  }, 60_000)

  test('burned-in captions keep the srt away from players that auto-load it', async (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    const out = await chromiumFfmpeg.render(job(dir, base), dir, () => {})
    // VLC and mpv show a same-named .srt beside the video: captions twice.
    expect(dirname(out.srt)).toBe('renders/srt')
    expect(basename(out.srt, '.srt')).toBe(basename(out.mp4, '.mp4'))
    expect(existsSync(join(dir, out.srt))).toBe(true)
    expect(existsSync(join(dir, out.mp4.replace(/\.mp4$/, '.srt')))).toBe(false)
  }, 60_000)

  test('without burned-in captions the srt sits beside the video, for players to load', async (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    const j = job(dir, base)
    const out = await chromiumFfmpeg.render(
      { ...j, project: { ...j.project, captions: false } },
      dir,
      () => {},
    )
    expect(out.srt).toBe(out.mp4.replace(/\.mp4$/, '.srt'))
    expect(existsSync(join(dir, out.srt))).toBe(true)
  }, 60_000)

  test('chromium-nvenc encodes with the GPU, where there is one', async (ctx) => {
    if (!(await chromiumNvenc.check()).ok) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    const out = await chromiumNvenc.render(job(dir, base), dir, () => {})
    const codec = execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height',
      '-of',
      'csv=p=0',
      join(dir, out.mp4),
    ]).toString()
    expect(codec).toMatch(/^h264,1080,1920/)
  }, 60_000)

  test('render fails with scene id when a scene throws', async (ctx) => {
    if (!ready) return ctx.skip()
    const dir = mkdtempSync(join(tmpdir(), 'formercial-test-'))
    await expect(chromiumFfmpeg.render(job(dir, `${base}?fail`), dir, () => {})).rejects.toThrow(
      'scene b: boom',
    )
  }, 60_000)

  test('removes the work folder on failure', async (ctx) => {
    if (!ready) return ctx.skip()
    const ws = createWorkspace(memoryStorage())
    let seen = ''
    await expect(
      withWorkdir(ws, 'demo', [], async (dir) => {
        seen = dir
        writeFileSync(join(dir, 'x'), '')
        await chromiumFfmpeg.render(job(dir, `${base}?fail`), dir, () => {})
        return { result: null, outputs: [] }
      }),
    ).rejects.toThrow('scene b')
    expect(existsSync(seen)).toBe(false)
  }, 60_000)
})

describe('bedPlan', () => {
  let ready = false
  let dir = ''
  beforeAll(async () => {
    ready = await hasCommand('ffmpeg')
    if (!ready) return
    dir = mkdtempSync(join(tmpdir(), 'formercial-bed-'))
  })
  /** A sine track of `seconds`, ending away from a zero crossing. */
  const track = (seconds: number) => {
    const file = join(dir, `t${seconds}.wav`)
    if (!existsSync(file))
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=333:duration=${seconds}:sample_rate=48000`,
        '-ac',
        '2',
        file,
      ])
    return file
  }

  test('a track that already outlasts the picture is used once', async (ctx) => {
    if (!ready) return ctx.skip()
    expect(await bedPlan(track(8), 5)).toMatchObject({ copies: 1, loop: false })
  })

  test('a shorter track is repeated in enough crossfaded copies to cover it', async (ctx) => {
    if (!ready) return ctx.skip()
    const { copies, overlap, loop } = await bedPlan(track(4), 10)
    expect(loop).toBe(false)
    // Each copy after the first adds (4 - overlap) seconds.
    expect(4 + (copies - 1) * (4 - overlap)).toBeGreaterThanOrEqual(10)
    // And no more copies than that needs.
    expect(4 + (copies - 2) * (4 - overlap)).toBeLessThan(10)
  })

  test('too many seams falls back to the demuxer loop rather than a huge input list', async (ctx) => {
    if (!ready) return ctx.skip()
    // A 2 s sample under a 10 minute lesson would be hundreds of inputs.
    expect(await bedPlan(track(2), 600)).toMatchObject({ copies: 1, loop: true })
  })
})
