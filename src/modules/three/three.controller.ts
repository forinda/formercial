// The GLTF decoders, served out of the installed three package. The list and
// the folder are in core/render/three-libs.ts, which the server a headless
// render starts reads too: one list, so the two cannot drift.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Controller, Get, type RequestContext } from '@forinda/kickjs'
import { THREE_LIBS, threeLibsDir } from '@/core/render/three-libs'

const LIBS = threeLibsDir()

@Controller()
export class ThreeController {
  @Get('/:dir/:name')
  async file(ctx: RequestContext) {
    const key = `${ctx.params.dir}/${ctx.params.name}`
    const type = THREE_LIBS[key]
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
