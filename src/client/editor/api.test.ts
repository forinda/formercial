import { afterEach, describe, expect, test, vi } from 'vitest'
import { api } from './useProject'

const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
})

const answers = (status: number, body: unknown) => {
  globalThis.fetch = vi.fn(
    async () => new Response(JSON.stringify(body), { status }),
  ) as unknown as typeof globalThis.fetch
}

describe('what a failed request throws', () => {
  test('it carries the status and the body, not only the words', async () => {
    // A 409 on trusting carries the version the editor has to catch up to.
    // Thrown as text alone, that version is lost and every retry repeats the
    // one the server just refused.
    answers(409, { detail: 'it moved on', version: 'v7' })
    const err = await api('/x', { method: 'POST', json: {} }).then(
      () => null,
      (e: Error & { status?: number; body?: { version?: string } }) => e,
    )
    expect(err?.message).toBe('it moved on')
    expect(err?.status).toBe(409)
    expect(err?.body?.version).toBe('v7')
  })

  test('a missing-tools answer still reads as one sentence', () => {
    answers(400, { detail: "can't run here", missing: ['ffmpeg', 'chromium'] })
    return expect(api('/x')).rejects.toThrow("can't run here (missing: ffmpeg, chromium)")
  })
})
