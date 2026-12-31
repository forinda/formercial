// The GLTF decoders, out of the installed three package.
//
// DRACO and KTX2 fetch their decoders at runtime by a fixed filename under a
// path the loader is given, so they cannot be bundled or hashed: they have to
// be served. They are already on disk in three/examples/jsm/libs, so they are
// read from there rather than vendored — a megabyte of wasm that would then
// have to be kept in step with the package.
//
// One list, because both front doors serve them: the app's /three route and the
// server a headless render starts. Two lists would drift, and the one that
// drifted would 404 part-way through a render of a compressed model.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/**
 * Exactly the files the two loaders ask for, by name.
 *
 * An allowlist and not a path join: this reads from node_modules, and a name
 * taken from the request would otherwise be a way to ask for anything in there.
 */
export const THREE_LIBS: Record<string, string> = {
  'draco/draco_decoder.js': 'text/javascript',
  'draco/draco_decoder.wasm': 'application/wasm',
  'draco/draco_wasm_wrapper.js': 'text/javascript',
  'basis/basis_transcoder.js': 'text/javascript',
  'basis/basis_transcoder.wasm': 'application/wasm',
}

/**
 * Where they are on disk. three's exports map does not expose package.json, so
 * the package root is taken from its build entry: .../three/build/three.cjs.
 */
export const threeLibsDir = () =>
  join(dirname(dirname(createRequire(import.meta.url).resolve('three'))), 'examples', 'jsm', 'libs')
