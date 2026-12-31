import { describe, expect, test } from 'vitest'
import { run } from './media'

describe('run with a signal', () => {
  test('kills the child instead of waiting it out', async () => {
    // A mux of a long video is minutes of work. Without this, stopping the
    // queue waited out every second of it.
    const control = new AbortController()
    const started = Date.now()
    const done = run('sleep', ['30'], control.signal)
    setTimeout(() => control.abort(new Error('stopped')), 50)
    await expect(done).rejects.toThrow('stopped')
    // Nowhere near the 30 seconds the child asked for.
    expect(Date.now() - started).toBeLessThan(5_000)
  }, 10_000)

  test('a signal already aborted never starts the child', async () => {
    await expect(run('sleep', ['30'], AbortSignal.abort(new Error('gone')))).rejects.toThrow('gone')
  })

  test('without a signal it still runs to completion', async () => {
    expect(await run('echo', ['ok'])).toContain('ok')
  })
})
