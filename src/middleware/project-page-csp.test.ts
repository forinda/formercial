import { describe, expect, test } from 'vitest'
import { APP_POLICY } from '@/middleware/project-page-csp'

describe('the policy the app serves', () => {
  test('says what project code may reach, and refuses framing', () => {
    expect(APP_POLICY).toContain("connect-src 'self'")
    expect(APP_POLICY).toContain("frame-ancestors 'none'")
    // Required, not an oversight: blocks are compiled with new Function.
    expect(APP_POLICY).toContain("'unsafe-eval'")
    // FilePreview frames a blob: URL for a PDF or an HTML file.
    expect(APP_POLICY).toContain("frame-src 'self' blob:")
  })
})
