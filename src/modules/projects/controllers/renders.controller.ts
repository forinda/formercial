import { Controller, Get, Post, getEnv, reply, type RequestContext } from '@forinda/kickjs'
import { McpTool } from '@forinda/kickjs-mcp'
import { z } from 'zod'
import type { Format } from '@/core/project/project'
import { renderOrigin } from '../http/render-origin'
import { ListRendersUseCase } from '../use-cases/list-renders.use-case'
import { PreviewFramesUseCase } from '../use-cases/preview-frames.use-case'
import { StartRenderUseCase } from '../use-cases/start-render.use-case'

@Controller()
export class RendersController {
  constructor(
    private readonly listRenders: ListRendersUseCase,
    private readonly startRender: StartRenderUseCase,
    private readonly previewFrames: PreviewFramesUseCase,
  ) {}

  @McpTool({
    name: 'get_renders',
    description:
      'Render jobs with their state and progress, the finished files, and `folder`: where the files are on disk.',
    annotations: { readOnlyHint: true },
  })
  @Get('/:slug/renders')
  renders(ctx: RequestContext) {
    return this.listRenders.execute(ctx.params.slug)
  }

  @McpTool({
    name: 'render_project',
    description:
      'Queue a render, returning at once with job ids. Poll get_renders for progress. Takes about 2-3 times the length of the spot.',
    inputSchema: z.object({
      format: z
        .enum(['16:9', '9:16', '1:1', 'all'])
        .describe("A format, or 'all' for the project's formats"),
      driver: z
        .string()
        .optional()
        .describe('A driver from list_drivers; default FORMERCIAL_DRIVER'),
      fps: z.number().int().min(1).max(60).optional().describe('Frames per second'),
    }),
  })
  @Post('/:slug/renders')
  async render(ctx: RequestContext) {
    return reply.accepted(
      await this.startRender.execute({
        slug: ctx.params.slug,
        driver: ctx.body?.driver === undefined ? undefined : String(ctx.body.driver),
        format: ctx.body?.format,
        fps: ctx.body?.fps,
        origin: renderOrigin(ctx.req as never, getEnv('PORT')),
      }),
    )
  }

  @McpTool({
    name: 'preview_frame',
    description:
      'Draw one moment of a project as a PNG, in seconds, without rendering it. Give `scene` instead of `at` for the middle of a scene, or `count` for a strip of frames across the whole video. Returns the files written and anything the page reported, like a picture that would not load.',
    inputSchema: z.object({
      slug: z.string().describe('The project, from list_projects'),
      format: z.enum(['16:9', '9:16', '1:1']).optional().describe("Default '16:9'"),
      at: z.number().min(0).optional().describe('Seconds into the video; default its middle'),
      scene: z.string().optional().describe('A scene id: its middle is drawn'),
      count: z
        .number()
        .int()
        .min(1)
        .max(12)
        .optional()
        .describe('Several frames spread across the video, instead of one'),
    }),
  })
  @Post('/:slug/previews')
  async preview(ctx: RequestContext) {
    return this.previewFrames.execute({
      slug: ctx.params.slug,
      format: (ctx.body?.format as Format | undefined) ?? '16:9',
      at: ctx.body?.at === undefined ? undefined : Number(ctx.body.at),
      scene: ctx.body?.scene === undefined ? undefined : String(ctx.body.scene),
      count: ctx.body?.count === undefined ? undefined : Number(ctx.body.count),
      origin: renderOrigin(ctx.req as never, getEnv('PORT')),
    })
  }
}
