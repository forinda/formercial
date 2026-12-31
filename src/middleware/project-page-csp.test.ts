import { describe, expect, test } from 'vitest'
import { isProjectPage } from '@/middleware/project-page-csp'

describe('which pages get the policy', () => {
  test('the editor and the render page, with or without a query', () => {
    expect(isProjectPage('/p/demo')).toBe(true)
    expect(isProjectPage('/p/demo/')).toBe(true)
    expect(isProjectPage('/p/demo/render/9x16')).toBe(true)
    expect(isProjectPage('/p/demo/render/9x16?t=2')).toBe(true)
  })

  test('not the file route, which sets its own stricter one', () => {
    // Setting this policy there would replace "sandbox; default-src 'none'"
    // with something far more permissive.
    expect(isProjectPage('/p/demo/file/logo.svg')).toBe(false)
    expect(isProjectPage('/p/demo/renders')).toBe(false)
    expect(isProjectPage('/api/v1/projects/demo')).toBe(false)
    expect(isProjectPage('/p')).toBe(false)
  })
})
