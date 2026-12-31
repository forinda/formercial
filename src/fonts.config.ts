// Fonts your plugin brings with it.
//
// These go through the same path as a project's own stored fonts, and for the
// same reason: an @font-face cannot live in a shadow root, so player.ts writes
// all of them to the page. A plugin injecting its own stylesheet would work in
// the preview and then quietly fall back to a default font in a render.
//
//   registerFontFace({
//     family: 'Plugin Sans',
//     weight: 500,
//     url: '/assets/plugin-sans.woff2',  // https, or a path the app serves
//     kind: 'woff2',
//   })
//
// No scope on the family: a font family is a real name belonging to whoever made
// the font, and `myorg/Inter` is not a font.
import { registerFontFace } from '@/core/assets/fonts'

export { registerFontFace }
