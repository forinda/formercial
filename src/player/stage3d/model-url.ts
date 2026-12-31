/**
 * Whether a model may load this URL. A .glb can point at other files, and projects
 * get shared, so a model may load only itself and what's embedded in it. Otherwise,
 * opening or rendering a project could send requests anywhere.
 */
export function modelMayLoad(url: string, model: string, page: string): boolean {
  try {
    const target = new URL(url, page)
    if (target.protocol === 'data:' || target.protocol === 'blob:') return true
    return target.href === new URL(model, page).href
  } catch {
    return false
  }
}

/**
 * The decoder files the two compressed-model loaders fetch, by exact path.
 *
 * They go through the model's own LoadingManager, so without this they are
 * refused as "outside the file" — the guard above is about what a shared .glb
 * may reach, and a decoder is the app's own code, not the model's content.
 *
 * Listed rather than matched by prefix, and same-origin only: the point of the
 * guard is that a model cannot name what gets fetched, which a `/three/`
 * wildcard would hand back to it.
 */
const DECODERS = new Set([
  '/three/draco/draco_decoder.js',
  '/three/draco/draco_decoder.wasm',
  '/three/draco/draco_wasm_wrapper.js',
  '/three/basis/basis_transcoder.js',
  '/three/basis/basis_transcoder.wasm',
])

/** Whether this URL is one of those decoder files, served by this app. */
export function isDecoderUrl(url: string, page: string): boolean {
  try {
    const target = new URL(url, page)
    return target.origin === new URL(page).origin && DECODERS.has(target.pathname)
  } catch {
    return false
  }
}
