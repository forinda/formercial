import { describe, expect, test } from 'vitest'
import { setsOwnPolicy } from '@/middleware/project-page-csp'

describe('which routes keep their own stricter policy', () => {
  test('the ones that serve someone else’s file', () => {
    expect(setsOwnPolicy('/p/demo/file/logo.svg')).toBe(true)
    expect(setsOwnPolicy('/tools/jobs/1/files/out.pdf')).toBe(true)
    expect(setsOwnPolicy('/signing/abc')).toBe(true)
    expect(setsOwnPolicy('/signatures/1')).toBe(true)
  })

  test('the app’s own pages get the app policy, whatever their case', () => {
    // The router matches a path case-insensitively, so /P/demo serves the
    // editor. A case-sensitive check here would have left it with no policy.
    expect(setsOwnPolicy('/p/demo')).toBe(false)
    expect(setsOwnPolicy('/P/demo')).toBe(false)
    expect(setsOwnPolicy('/p/demo/RENDER/9x16')).toBe(false)
    expect(setsOwnPolicy('/')).toBe(false)
    expect(setsOwnPolicy('/fun')).toBe(false)
  })

  test('and the file routes keep theirs whatever their case too', () => {
    expect(setsOwnPolicy('/P/demo/FILE/logo.svg')).toBe(true)
    expect(setsOwnPolicy('/TOOLS/jobs/1/files/out.pdf')).toBe(true)
  })
})
