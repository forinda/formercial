// @vitest-environment node
import { describe, expect, test } from 'vitest'
import type { Check } from '@/core/voice/provider'
import type { RenderDriver } from '@/core/render/driver'
import { commands, doctorReport } from './commands'

const ready = (name: string): { name: string; check: Check } => ({
  name,
  check: { ok: true, missing: [] },
})
const lacking = (name: string, missing: string[]): { name: string; check: Check } => ({
  name,
  check: { ok: false, missing },
})
const said = (r: { lines: string[] }) => r.lines.join('\n')

describe('what this machine can do', () => {
  test('names what is missing, and how to get it', () => {
    // The text comes from the driver, which knows what it looked for: this is
    // the whole first-run experience for someone who found it on npm.
    const r = doctorReport(
      [
        lacking('x/farm', [
          'chromium (set CHROME, or npx playwright install chromium-headless-shell)',
        ]),
      ],
      [lacking('x/speaker', ['edge-tts (pipx install edge-tts)'])],
    )
    expect(r.canRender).toBe(false)
    expect(said(r)).toContain('npx playwright install chromium-headless-shell')
    expect(said(r)).toContain('pipx install edge-tts')
    expect(said(r)).toContain('No render driver can run here')
  })

  test('a machine that can render but not speak is told which it is', () => {
    const r = doctorReport([ready('x/farm')], [lacking('x/speaker', ['edge-tts'])])
    expect(r.canRender).toBe(true)
    expect(said(r)).toContain('Renders will work')
    expect(said(r)).toContain('the clips it already has')
  })

  test('and one that can do both says so once', () => {
    const r = doctorReport([ready('x/farm')], [ready('x/speaker')])
    expect(r.canRender).toBe(true)
    expect(said(r)).toContain('Everything a render needs is here')
    expect(said(r)).not.toContain('missing')
  })

  test('one driver that works is enough, whatever the others say', () => {
    const r = doctorReport(
      [lacking('x/nvenc', ['an NVIDIA card']), ready('x/farm')],
      [ready('x/speaker')],
    )
    expect(r.canRender).toBe(true)
    expect(said(r)).toContain('an NVIDIA card')
  })
})

describe('before a render, not at the first frame', () => {
  const broken: RenderDriver = {
    name: 'x/farm',
    check: async () => ({ ok: false, missing: ['a render farm'] }),
    render: async () => ({ mp4: 'a.mp4', srt: 'a.srt' }),
  }

  test('a render stops before it reads the project', async () => {
    const cmd = commands({
      projectRoot: process.cwd(),
      log: () => {},
      config: { drivers: [broken] },
    })
    // The project does not exist: reaching it would mean a different error.
    await expect(cmd.render('no-such-project', { driver: 'x/farm' })).rejects.toThrow(
      /a render farm.*formercial doctor/s,
    )
  })
})
