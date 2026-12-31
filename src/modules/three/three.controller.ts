// The GLTF decoders, served out of the installed three package.
//
// DRACO and KTX2 fetch their decoders at runtime by a fixed filename under a
// path the loader is given, so they cannot be bundled or hashed: they have to
// be served. They are already on disk in three/examples/jsm/libs, so they are
// read from there rather than copied into the repo — a megabyte of vendored
// wasm that would then have to be kept in step with the package.
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Controller, Get, type RequestContext } from '@forinda/kickjs'

// three's exports map does not expose package.json, so the package root is
// taken from its build entry: .../three/build/three.cjs — two levels up.
const LIBS = join(
  dirname(dirname(createRequire(import.meta.url).resolve('three'))),
  'examples',
  'jsm',
  'libs',
)

/**
 * Exactly the files the two loaders ask for, by name.
 *
 * An allowlist and not a path join: this reads from node_modules, and a name
 * taken from the request would otherwise be a way to ask for anything else in
 * there.
 */
const FILES: Record<string, string> = {
  'draco/draco_decoder.js': 'text/javascript',
  'draco/draco_decoder.wasm': 'application/wasm',
  'draco/draco_wasm_wrapper.js': 'text/javascript',
  'basis/basis_transcoder.js': 'text/javascript',
  'basis/basis_transcoder.wasm': 'application/wasm',
}

@Controller()
export class ThreeController {
  @Get('/:dir/:name')
  async file(ctx: RequestContext) {
    const key = `${ctx.params.dir}/${ctx.params.name}`
    const type = FILES[key]
    if (!type) return ctx.sendResponse(new Response('no such decoder', { status: 404 }))
    const bytes = await readFile(join(LIBS, key))
    return ctx.sendResponse(
      new Response(bytes as unknown as BodyInit, {
        headers: {
          'content-type': type,
          'x-content-type-options': 'nosniff',
          // Named after a version of three and read from it: safe to keep, and
          // a render fetches them once per page rather than once per model.
          'cache-control': 'public, max-age=3600',
        },
      }),
    )
  }
}
