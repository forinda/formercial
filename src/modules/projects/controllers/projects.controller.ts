// Projects are addressed by slug. Each route hands its task to a use case.
import {
  Controller,
  Get,
  HttpException,
  Post,
  Put,
  reply,
  type RequestContext,
  Inject,
  ProblemException,
} from '@forinda/kickjs'
import { McpTool } from '@forinda/kickjs-mcp'
import { z } from 'zod'
import { SLUG, type Project } from '@/core/project/project'
import type { Workspace } from '@/core/storage/workspace'
import { ProjectEvents } from '../services/project-events.service'
import { TRUST, WORKSPACE } from '../tokens'
import { CreateProjectUseCase } from '../use-cases/create-project.use-case'
import { GetProjectUseCase } from '../use-cases/get-project.use-case'
import { SetTrustUseCase, TrustMovedOn } from '../use-cases/set-trust.use-case'
import type { Trust } from '@/core/storage/trust'
import { UpdateProjectUseCase } from '../use-cases/update-project.use-case'

@Controller()
export class ProjectsController {
  constructor(
    @Inject(WORKSPACE) private readonly ws: Workspace,
    private readonly projectEvents: ProjectEvents,
    private readonly createProject: CreateProjectUseCase,
    private readonly getProject: GetProjectUseCase,
    private readonly updateProject: UpdateProjectUseCase,
    private readonly setTrustUseCase: SetTrustUseCase,
    @Inject(TRUST) private readonly trust: Trust,
  ) {}

  @McpTool({
    name: 'list_projects',
    description: 'Every commercial in the workspace, as { slug, name, scenes, formats, colors }.',
    annotations: { readOnlyHint: true },
  })
  @Get('/')
  list() {
    return this.ws.list()
  }

  @McpTool({
    name: 'create_project',
    description:
      'Create a commercial, blank or from a preset (see list_presets). Returns its slug.',
    inputSchema: z.object({
      name: z.string().describe('Display name; the slug comes from it'),
      preset: z.string().optional().describe('A preset id from list_presets'),
      theme: z
        .string()
        .optional()
        .describe("A theme id from list_themes; default the preset's own"),
    }),
  })
  @Post('/')
  async create(ctx: RequestContext) {
    const preset = ctx.body?.preset ? String(ctx.body.preset) : undefined
    const theme = ctx.body?.theme ? String(ctx.body.theme) : undefined
    return reply.created(
      await this.createProject.execute({ name: String(ctx.body?.name ?? ''), preset, theme }),
    )
  }

  @McpTool({
    name: 'get_project',
    description:
      'Read a commercial: its project.json as `project`, the `version` to send back with update_project, its voice `clips`, and whether the code it carries — custom scenes and its own plugins — is `trusted`.',
    annotations: { readOnlyHint: true },
  })
  @Get('/:slug')
  read(ctx: RequestContext) {
    return this.getProject.execute(ctx.params.slug)
  }

  @McpTool({
    name: 'update_project',
    description:
      'Replace a project.json. Send the version from get_project; a stale one is refused with the current version. Code a project carries — a custom scene script or one of its own plugins — needs the user to trust it in the editor before it runs or renders: `trusted: false` in the answer means ask them to.',
    inputSchema: z.object({
      project: z.record(z.string(), z.unknown()).describe('The whole project; see project_schema'),
      baseVersion: z.string().describe('The version this edit started from'),
    }),
  })
  @Put('/:slug')
  write(ctx: RequestContext) {
    const { project, baseVersion } = ctx.body ?? {}
    const viaAgent = Boolean(ctx.headers['x-mcp-tool'])
    const fromEditor = ctx.headers['x-formercial-editor'] === '1' && !viaAgent
    return this.updateProject.execute({
      slug: ctx.params.slug,
      project: project as Project,
      baseVersion: String(baseVersion ?? ''),
      from: viaAgent ? 'agent' : fromEditor ? 'editor' : 'app',
    })
  }

  /**
   * What a trust decision here would be about: each piece of code the project
   * carries, and whether it is new, changed since the last decision, or the
   * same code that was trusted before.
   */
  @Get('/:slug/trust')
  async trustStanding(ctx: RequestContext) {
    const { project, version } = await this.ws.read(ctx.params.slug)
    return {
      // The version this list describes, from the same read. A decision is
      // posted against a version, and the reader has to be told about that
      // same one: a list describing code they are no longer looking at is
      // worse than no list.
      version,
      trusted: await this.trust.isTrusted(ctx.params.slug, project),
      parts: await this.trust.standing(ctx.params.slug, project),
    }
  }

  @Post('/:slug/trust')
  async setTrust(ctx: RequestContext) {
    try {
      await this.setTrustUseCase.execute(
        ctx.params.slug,
        ctx.body?.trusted === true,
        typeof ctx.body?.version === 'string' ? ctx.body.version : undefined,
      )
    } catch (err) {
      // 409, the same answer a stale write gets, carrying the version to reload.
      if (err instanceof TrustMovedOn)
        throw new ProblemException({ status: 409, detail: err.message, version: err.version })
      throw err
    }
    return reply.noContent()
  }

  @Get('/:slug/events')
  events(ctx: RequestContext) {
    const { slug } = ctx.params
    if (!SLUG.test(slug)) throw HttpException.badRequest('invalid project name')
    const sse = ctx.sse()
    sse.onClose(this.projectEvents.listen(slug, sse))
  }
}
