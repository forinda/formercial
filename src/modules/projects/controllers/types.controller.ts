// What can go in a scene, one piece at a time.
//
// `project_schema` answers the same question by handing over every block
// variant, the whole actor union and every theme field at once: an agent that
// wants to add one `code` block pays for all of it and then hunts for the
// useful part. These are the same registries, read one entry at a time.
import { Controller, Get, Inject, type RequestContext } from '@forinda/kickjs'
import { McpTool } from '@forinda/kickjs-mcp'
import { z } from 'zod'
import {
  actorKindNames,
  actorVariant,
  blockTypeNames,
  blockVariant,
  fieldsOf,
  transitionNames,
} from '@/core/project/project'
import { BLANK_BLOCKS } from '@/core/project/examples'
import { FORMAT_NAMES } from '@/core/project/project'
import { driverReport, type Registry } from '@/core/render/registry'
import { presets } from '@/presets'
import { REGISTRY } from '../tokens'
import { version } from '../../../../package.json'

const jsonSchema = (variant: z.ZodObject) =>
  z.toJSONSchema(variant, { io: 'input', unrepresentable: 'any' })

@Controller()
export class TypesController {
  constructor(@Inject(REGISTRY) private readonly registry: Registry) {}

  /**
   * What this instance can actually do.
   *
   * Not what the version an agent was trained on could do: a build with extra
   * plugins has block types and actor kinds that are not in any documentation
   * the agent read, and an older one is missing some it is sure of. Both
   * failures are silent without this.
   */
  @McpTool({
    name: 'list_capabilities',
    description:
      'What this build of formercial can do: its version, the formats, every block type, transition, 3D actor kind and preset it knows, and the render drivers with whether each can run here. Read it before writing a project against remembered feature lists.',
    annotations: { readOnlyHint: true },
  })
  @Get('/capabilities')
  async capabilities() {
    return {
      version,
      formats: FORMAT_NAMES,
      blocks: blockTypeNames(),
      transitions: transitionNames(),
      actors: actorKindNames(),
      presets: presets().map((p) => p.id),
      // Each with whether it can run here, since a driver that is listed and
      // missing its ffmpeg is not a capability.
      drivers: await driverReport(this.registry),
    }
  }
  @McpTool({
    name: 'list_block_types',
    description:
      'Every kind of block a scene can hold, with the fields each one takes. Cheap: read this, then block_schema for the one you want.',
    annotations: { readOnlyHint: true },
  })
  @Get('/blocks')
  blocks() {
    return blockTypeNames().map((type) => ({
      type,
      fields: fieldsOf(blockVariant(type)!),
    }))
  }

  @McpTool({
    name: 'block_schema',
    description:
      'The JSON Schema of one block type, with a filled-in example of it — the same one the editor drops in when you add that block.',
    inputSchema: z.object({
      type: z.string().describe('A block type from list_block_types, like "code" or "stage3d"'),
    }),
    annotations: { readOnlyHint: true },
  })
  @Get('/blocks/:type')
  block(ctx: RequestContext) {
    const type = ctx.params.type
    const variant = blockVariant(type)
    // Named rather than merely missing: a typo and an unregistered plugin
    // type look the same from here, and the list is the answer to both.
    if (!variant) return { error: `no block type "${type}"`, types: blockTypeNames() }
    return {
      type,
      schema: jsonSchema(variant),
      example: BLANK_BLOCKS[type as keyof typeof BLANK_BLOCKS],
    }
  }

  @McpTool({
    name: 'list_actor_kinds',
    description:
      'Every kind of thing a stage3d block can hold — shapes, a car, a graph, the measuring overlays — with the fields each takes.',
    annotations: { readOnlyHint: true },
  })
  @Get('/actors')
  actors() {
    return actorKindNames().map((kind) => ({ kind, fields: fieldsOf(actorVariant(kind)!) }))
  }

  @McpTool({
    name: 'actor_schema',
    description: 'The JSON Schema of one 3D actor kind.',
    inputSchema: z.object({
      kind: z.string().describe('An actor kind from list_actor_kinds, like "box" or "vector"'),
    }),
    annotations: { readOnlyHint: true },
  })
  @Get('/actors/:kind')
  actor(ctx: RequestContext) {
    const kind = ctx.params.kind
    const variant = actorVariant(kind)
    if (!variant) return { error: `no actor kind "${kind}"`, kinds: actorKindNames() }
    return { kind, schema: jsonSchema(variant) }
  }

  @McpTool({
    name: 'list_transitions',
    description: 'Every transition a scene can be entered with, including any this build added.',
    annotations: { readOnlyHint: true },
  })
  @Get('/transitions')
  transitions() {
    return transitionNames()
  }
}
