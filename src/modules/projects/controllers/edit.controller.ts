// Change one scene, or one block, instead of re-sending the whole project.
import { Controller, HttpException, Post, type RequestContext } from '@forinda/kickjs'
import { McpTool } from '@forinda/kickjs-mcp'
import { z } from 'zod'
import { EditProjectUseCase, EditRefused } from '../use-cases/edit-project.use-case'

/** Every edit carries these: which project, and the version it started from. */
const base = {
  baseVersion: z
    .string()
    .describe('The version from get_project. A stale one is refused with the current version.'),
}
const sceneId = { scene: z.string().describe('A scene id, as get_project lists them') }

const num = (v: unknown) => Number(v)

@Controller()
export class EditController {
  constructor(private readonly edits: EditProjectUseCase) {}

  /**
   * One place where a refused edit becomes an answer.
   *
   * 422 with the problems, rather than a 500: the edit was understood and is
   * being declined, and the caller's next move is in the list.
   */
  private async run<T>(work: () => Promise<T>) {
    try {
      return await work()
    } catch (err) {
      if (err instanceof EditRefused)
        throw HttpException.unprocessable(
          err.message,
          err.problems.map((p) => ({ field: p.at, message: p.message })),
        )
      throw err
    }
  }

  @McpTool({
    name: 'add_scene',
    description:
      'Add one scene, without re-sending the rest of the project. The whole project is checked before anything is saved.',
    inputSchema: z.object({
      ...base,
      sceneBody: z.record(z.string(), z.unknown()).describe('The scene; see project_schema'),
      at: z.number().int().min(0).optional().describe('Where to put it; default last'),
    }),
  })
  @Post('/:slug/scenes')
  addScene(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.addScene(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        b.sceneBody ?? b.scene,
        b.at === undefined ? undefined : num(b.at),
      ),
    )
  }

  @McpTool({
    name: 'update_scene',
    description:
      'Change some fields of one scene, by id. Only the fields you send are touched; the rest of the scene, blocks included, stays as it is.',
    inputSchema: z.object({
      ...base,
      ...sceneId,
      patch: z.record(z.string(), z.unknown()).describe('The fields to change'),
    }),
  })
  @Post('/:slug/scenes/update')
  updateScene(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.updateScene(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        String(b.scene ?? ''),
        (b.patch ?? {}) as Record<string, unknown>,
      ),
    )
  }

  @McpTool({
    name: 'remove_scene',
    description: 'Take one scene out, by id.',
    inputSchema: z.object({ ...base, ...sceneId }),
  })
  @Post('/:slug/scenes/remove')
  removeScene(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.removeScene(ctx.params.slug, String(b.baseVersion ?? ''), String(b.scene ?? '')),
    )
  }

  @McpTool({
    name: 'move_scene',
    description: 'Move one scene to another place in the running order.',
    inputSchema: z.object({
      ...base,
      ...sceneId,
      to: z.number().int().min(0).describe('Its new place, counting from 0'),
    }),
  })
  @Post('/:slug/scenes/move')
  moveScene(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.moveScene(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        String(b.scene ?? ''),
        num(b.to),
      ),
    )
  }

  @McpTool({
    name: 'add_block',
    description:
      'Add one block to a scene. See list_block_types and block_schema for what a block may be.',
    inputSchema: z.object({
      ...base,
      ...sceneId,
      block: z.record(z.string(), z.unknown()).describe('The block; see block_schema'),
      at: z.number().int().min(0).optional().describe('Where in the scene; default last'),
    }),
  })
  @Post('/:slug/blocks')
  addBlock(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.addBlock(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        String(b.scene ?? ''),
        b.block,
        b.at === undefined ? undefined : num(b.at),
      ),
    )
  }

  @McpTool({
    name: 'update_block',
    description: 'Change some fields of one block, by its place in its scene.',
    inputSchema: z.object({
      ...base,
      ...sceneId,
      index: z.number().int().min(0).describe('Which block, counting from 0'),
      patch: z.record(z.string(), z.unknown()).describe('The fields to change'),
    }),
  })
  @Post('/:slug/blocks/update')
  updateBlock(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.updateBlock(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        String(b.scene ?? ''),
        num(b.index),
        (b.patch ?? {}) as Record<string, unknown>,
      ),
    )
  }

  @McpTool({
    name: 'remove_block',
    description: 'Take one block out of a scene, by its place in it.',
    inputSchema: z.object({
      ...base,
      ...sceneId,
      index: z.number().int().min(0).describe('Which block, counting from 0'),
    }),
  })
  @Post('/:slug/blocks/remove')
  removeBlock(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.removeBlock(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        String(b.scene ?? ''),
        num(b.index),
      ),
    )
  }

  @McpTool({
    name: 'move_block',
    description: 'Move one block within its scene, which is what changes the order they arrive in.',
    inputSchema: z.object({
      ...base,
      ...sceneId,
      from: z.number().int().min(0).describe('Which block, counting from 0'),
      to: z.number().int().min(0).describe('Its new place'),
    }),
  })
  @Post('/:slug/blocks/move')
  moveBlock(ctx: RequestContext) {
    const b = ctx.body ?? {}
    return this.run(() =>
      this.edits.moveBlock(
        ctx.params.slug,
        String(b.baseVersion ?? ''),
        String(b.scene ?? ''),
        num(b.from),
        num(b.to),
      ),
    )
  }
}
