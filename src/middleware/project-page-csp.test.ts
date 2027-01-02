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

  test('lets a model fetch the blob: URLs its own textures live in', () => {
    // GLTFLoader pulls each image embedded in a .glb out into a blob: URL and
    // hands it to ImageBitmapLoader, which fetches it. A blob: URL is not
    // 'self', so without this every textured model rendered plain white while
    // its geometry loaded fine.
    const connect = APP_POLICY.split('; ').find((d) => d.startsWith('connect-src'))
    expect(connect).toBe("connect-src 'self' blob:")
  })
})
