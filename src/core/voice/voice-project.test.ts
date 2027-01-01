import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { memoryStorage } from '@forinda/kickjs-storage'
import { describe, expect, test } from 'vitest'
import { probeSeconds } from '@/core/media/media'
import { parseProject, starterProject, type Project } from '@/core/project/project'
import { createWorkspace } from '@/core/storage/workspace'
import type { VoiceProvider } from './provider'
import { clipLengths, voiceProject } from './voice-project'

const silence = (file: string, seconds = 1) => {
  mkdirSync(dirname(file), { recursive: true })
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=24000:cl=mono',
    '-t',
    String(seconds),
    file,
  ])
}

function fake() {
  const calls: string[] = []
  const provider: VoiceProvider = {
    name: 'fake',
    check: async () => ({ ok: true, missing: [] }),
    async speak(text, _opts, outFile) {
      calls.push(text)
      silence(outFile)
    },
  }
  return { provider, calls }
}

const project = (scenes: unknown[]): Project => parseProject({ ...starterProject('V'), scenes })
const scene = (id: string, caption: string, extra = {}) => ({
  id,
  kind: 'blocks',
  blocks: [],
  caption,
  ...extra,
})

async function setup(p: Project) {
  const ws = createWorkspace(memoryStorage())
  await ws.write('demo', p, null)
  return ws
}

// Each test runs ffmpeg several times; slow machines need more than 5s.
describe('voiceProject', { timeout: 20_000 }, () => {
  test('generates missing clips and stamps them', async () => {
    const ws = await setup(project([scene('a', 'Hello'), scene('b', 'World')]))
    const { provider, calls } = fake()
    const clips = await voiceProject(ws, 'demo', provider)
    expect(calls).toEqual(['Hello', 'World'])
    expect(clips.a?.path).toBe('voice/a.tts.mp3')
    expect(clips.a?.seconds).toBeCloseTo(1, 1)
    expect(await ws.stat('demo', 'voice/.made.json')).not.toBeNull()
  })

  test('reuses a clip when line, voice and rate are unchanged', async () => {
    const ws = await setup(project([scene('a', 'Hello')]))
    const { provider, calls } = fake()
    await voiceProject(ws, 'demo', provider)
    await voiceProject(ws, 'demo', provider)
    expect(calls).toHaveLength(1)
  })

  test('regenerates when the spoken line changes', async () => {
    const ws = await setup(project([scene('a', 'Hello')]))
    const { provider, calls } = fake()
    await voiceProject(ws, 'demo', provider)
    const { version } = await ws.read('demo')
    await ws.write('demo', project([scene('a', 'Hello', { spoken: 'Hello there' })]), version)
    await voiceProject(ws, 'demo', provider)
    expect(calls).toEqual(['Hello', 'Hello there'])
  })

  test("a recording wins over tts for voice: 'recording'", async () => {
    const ws = await setup(project([scene('a', 'Hello', { voice: 'recording' })]))
    const tmp = `${process.env.TMPDIR ?? '/tmp'}/formercial-rec-${process.pid}.webm`
    silence(tmp, 2)
    await ws.putFile('demo', 'voice/a.rec.webm', (await import('node:fs')).readFileSync(tmp))
    const { provider, calls } = fake()
    const clips = await voiceProject(ws, 'demo', provider)
    expect(calls).toEqual([])
    expect(clips.a?.path).toBe('voice/a.rec.webm')
    expect(clips.a?.seconds).toBeCloseTo(2, 1)
  })

  test('a new take of the same line is aligned again, even at the same size', async () => {
    // The stamp used to be the recording's size and its line, so a take that
    // replaced another of the same length kept the first take's word times.
    const ws = await setup(project([scene('a', 'Hello there', { voice: 'recording' })]))
    const tmp = `${process.env.TMPDIR ?? '/tmp'}/formercial-rec-retake-${process.pid}.webm`
    silence(tmp, 2)
    const { readFileSync } = await import('node:fs')
    await ws.putFile('demo', 'voice/a.rec.webm', readFileSync(tmp))
    const { provider } = fake()
    const aligner = {
      name: 'fake',
      check: async () => ({ ok: true, missing: [] }),
      align: async () => [
        { text: 'Hello', start: 0.1, end: 0.2 },
        { text: 'there', start: 0.3, end: 0.4 },
      ],
    }
    await voiceProject(ws, 'demo', provider, { aligner })
    const p0 = parseProject(
      JSON.parse(new TextDecoder().decode((await ws.getFile('demo', 'project.json'))!)),
    )
    const measured = (await clipLengths(ws, 'demo', p0)).a?.words
    expect(measured?.[0]).toMatchObject({ text: 'Hello', start: 0.1 })

    // Another take: the same line, the same number of bytes, different audio.
    const bytes = Uint8Array.from(readFileSync(tmp))
    bytes[bytes.length - 1] ^= 0xff
    await ws.putFile('demo', 'voice/a.rec.webm', bytes)
    const after = (await clipLengths(ws, 'demo', p0)).a?.words
    expect(after).toBeDefined()
    expect(after).not.toEqual(measured)
  })

  test("a recording's dead air is left out of its scene's length", async () => {
    const ws = await setup(project([scene('a', 'Hello', { voice: 'recording' })]))
    const tmp = `${process.env.TMPDIR ?? '/tmp'}/formercial-rec-trim-${process.pid}.wav`
    mkdirSync(dirname(tmp), { recursive: true })
    // A second of nothing, a second of tone, a second of nothing: the moment
    // between pressing record and speaking, and the one before stopping.
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=24000:cl=mono:d=1',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=24000:d=1',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=24000:cl=mono:d=1',
      '-filter_complex',
      '[0:a][1:a][2:a]concat=n=3:v=0:a=1',
      tmp,
    ])
    await ws.putFile('demo', 'voice/a.rec.webm', (await import('node:fs')).readFileSync(tmp))
    const clips = await voiceProject(ws, 'demo', fake().provider)

    // One second of speech out of three, so the scene is a second long and the
    // two after it do not get pushed by two.
    expect(clips.a?.seconds, `seconds ${clips.a?.seconds}`).toBeCloseTo(1, 1)
    expect(clips.a?.trim?.start).toBeCloseTo(1, 1)
    expect(clips.a?.trim?.end).toBeCloseTo(2, 1)
  })

  test("a scene's own gain is added to what its clip measured", async () => {
    const p = project([scene('a', 'Hello')])
    const withGain = { ...p, scenes: [{ ...p.scenes[0]!, gain: 3 }] }
    const ws = await setup(withGain)
    const clips = await voiceProject(ws, 'demo', fake().provider)
    // A synthetic clip measures nothing to correct, so the scene's own 3 dB is
    // the whole of it.
    expect(clips.a?.gain).toBe(3)
  })

  test('a clip that already existed is levelled once, not twice', async () => {
    const p = project([scene('a', 'Hello')])
    const withGain = { ...p, scenes: [{ ...p.scenes[0]!, gain: 3 }] }
    const ws = await setup(withGain)
    // Made on the first call, found on the second. clipLengths levels what it
    // finds, so levelling the merged set again added the scene's gain to itself:
    // 3 dB asked for, 6 dB delivered.
    await voiceProject(ws, 'demo', fake().provider)
    const again = await voiceProject(ws, 'demo', fake().provider)
    expect(again.a?.gain).toBe(3)
  })

  test('skips empty spoken lines', async () => {
    const ws = await setup(project([scene('a', 'Shown', { spoken: '   ' })]))
    const { provider, calls } = fake()
    const totals: number[] = []
    const clips = await voiceProject(ws, 'demo', provider, {
      onProgress: (_done, total) => totals.push(total),
    })
    expect(totals).toEqual([0])
    expect(calls).toEqual([])
    expect(clips.a).toBeUndefined()
  })

  test('only voices the scene asked for', async () => {
    const ws = await setup(project([scene('a', 'Hello'), scene('b', 'World')]))
    const { provider, calls } = fake()
    await voiceProject(ws, 'demo', provider, { only: 'b' })
    expect(calls).toEqual(['World'])
  })

  test('clipLengths reports made clips without generating', async () => {
    const p = project([scene('a', 'Hello'), scene('b', 'World')])
    const ws = await setup(p)
    const { provider, calls } = fake()
    await voiceProject(ws, 'demo', provider, { only: 'a' })
    const lengths = await clipLengths(ws, 'demo', p)
    expect(calls).toHaveLength(1)
    expect(lengths.a?.seconds).toBeCloseTo(1, 1)
    expect(lengths.b).toBeUndefined()
  })
})

describe('probeSeconds', () => {
  test('probeSeconds reads a 1s clip as ~1', async () => {
    const tmp = `${process.env.TMPDIR ?? '/tmp'}/formercial-probe-${process.pid}.mp3`
    silence(tmp)
    expect(await probeSeconds(tmp)).toBeCloseTo(1, 1)
  })

  test('keeps the word times a provider gives, with the clip', async () => {
    const ws = await setup(project([scene('a', 'Hi there')]))
    const words = [
      { text: 'Hi', start: 0.1, end: 0.3 },
      { text: 'there', start: 0.35, end: 0.7 },
    ]
    const provider: VoiceProvider = {
      name: 'timed',
      check: async () => ({ ok: true, missing: [] }),
      async speak(_text, _opts, outFile) {
        silence(outFile)
        return { words }
      },
    }
    expect((await voiceProject(ws, 'demo', provider)).a?.words).toEqual(words)
    const { project: p } = await ws.read('demo')
    expect((await clipLengths(ws, 'demo', p)).a?.words).toEqual(words)
  })
})
