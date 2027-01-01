// Two questions an agent had to render a video to answer: would this project
// be accepted, and how long would it be.
import { Controller, Get, Inject, Post, type RequestContext } from '@forinda/kickjs'
import { McpTool } from '@forinda/kickjs-mcp'
import { z } from 'zod'
import { checkProject } from '@/core/project/check'
import { resolveTimeline } from '@/core/project/timeline'
import { clipLengths } from '@/core/voice/voice-project'
import { sceneNeeds } from '@/player/player'
import type { Workspace } from '@/core/storage/workspace'
import { FORMAT_NAMES, type Format } from '@/core/project/project'
import { WORKSPACE } from '../tokens'

@Controller()
export class CheckController {
  constructor(@Inject(WORKSPACE) private readonly ws: Workspace) {}

  @McpTool({
    name: 'check_project',
    description:
      'Validate a project.json without storing it. Returns { ok, problems }, each problem with the path it is at, what is wrong, and the values a fixed field would have taken. Use it before update_project rather than learning from the failure.',
    inputSchema: z.object({
      project: z.record(z.string(), z.unknown()).describe('A whole project.json, as an object'),
    }),
    annotations: { readOnlyHint: true },
  })
  @Post('/')
  check(ctx: RequestContext) {
    const { ok, problems } = checkProject(ctx.body?.project)
    return { ok, problems }
  }

  @McpTool({
    name: 'resolve_timeline',
    description:
      'When each scene starts and how long it runs, and how long the whole video is — without rendering it. Lengths come from the scene minimum, the time its blocks need, and its voice clip, whichever is longest.',
    inputSchema: z.object({
      slug: z.string().describe('The project, from list_projects'),
      format: z
        .enum(FORMAT_NAMES)
        .optional()
        .describe('Cuts the way that format will: a scene or block kept for another is left out'),
    }),
    annotations: { readOnlyHint: true },
  })
  @Get('/:slug')
  async timeline(ctx: RequestContext) {
    const slug = ctx.params.slug
    const format = ctx.query?.format as Format | undefined
    const { project } = await this.ws.read(slug)
    const clips = await clipLengths(this.ws, slug, project)
    const timeline = resolveTimeline(project, clips, sceneNeeds, format)
    return {
      total: timeline.total,
      // The pieces that decide a length, so a surprising one can be read
      // rather than guessed at: the lead and the pause are the usual culprits.
      leadSeconds: project.leadSeconds,
      tailSeconds: project.tailSeconds,
      pauseSeconds: project.pauseSeconds,
      scenes: timeline.scenes.map((s) => ({
        id: s.id,
        start: s.start,
        length: s.length,
        voiced: !!s.clip,
        clipSeconds: s.clip?.seconds,
      })),
    }
  }
}
