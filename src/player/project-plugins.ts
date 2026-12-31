// A block a project brings with it.
//
// Same shape as a custom scene's script, and for the same reasons: compiled with
// new Function so drawing stays synchronous, no `import`, so it uses what the
// page has. The important part is what it is *not*: this runs only in the page,
// never on the Node side, so a project plugin cannot be a render driver, a voice
// provider or anything that touches the filesystem.
//
// It runs with the page's privileges, exactly as a custom scene does today. That
// is not isolation, and nothing here pretends otherwise — the control is the
// trust gate, which is per project, tied to a hash of this very script, and
// opt-in on this machine.
import type { Project } from '@/core/project/project'
import { PLUGIN_API, checkApi, checkPluginId } from '@/core/plugin-id'
import type { BlockCtx, BlockDef } from './blocks'

type PluginSpec = Project['plugins'][number]

/** What a plugin's script has to export. */
export type PluginBlock = {
  mount(root: HTMLElement, block: unknown, ctx: BlockCtx): (local: number) => void
  needs?(block: unknown): number
  css?: string
}

export function compilePlugin(spec: PluginSpec): PluginBlock {
  checkPluginId('plugin', spec.use)
  checkApi('plugin', spec.use, spec.api)
  const body = spec.script
    .replace(/^(\s*)export\s+default\s+/gm, '$1const __default = ')
    .replace(/^(\s*)export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm, '$1')
  const made = new Function(
    `${body}\n;return typeof mount === 'function' ? { mount, needs: typeof needs === 'function' ? needs : undefined, css: typeof css === 'string' ? css : undefined } : typeof __default === 'object' ? __default : undefined`,
  )() as PluginBlock | undefined
  if (!made || typeof made.mount !== 'function')
    throw new Error(
      `the plugin "${spec.use}" has no mount function: export function mount(root, block, ctx) { … }`,
    )
  return made
}

/**
 * Every plugin a project carries, by its id.
 *
 * One that fails — a bad id, the wrong API, a script that does not compile — is
 * left out and its reason recorded, rather than stopping the other blocks of a
 * project from drawing. The block then falls back to the built-in stand-in,
 * which says the plugin is missing.
 */
export function projectPlugins(project: Project): {
  blocks: Map<string, PluginBlock>
  failed: { use: string; why: string }[]
} {
  const blocks = new Map<string, PluginBlock>()
  const failed: { use: string; why: string }[] = []
  for (const spec of project.plugins ?? []) {
    try {
      if (blocks.has(spec.use)) throw new Error(`two plugins are named "${spec.use}"`)
      blocks.set(spec.use, compilePlugin(spec))
    } catch (err) {
      failed.push({ use: spec.use, why: (err as Error).message })
    }
  }
  return { blocks, failed }
}

/** A plugin's block, as the player draws blocks. */
export function asBlockDef(plugin: PluginBlock): BlockDef<never> {
  const def: {
    type: string
    needs(b: unknown): number
    mount(root: HTMLElement, b: unknown, ctx: BlockCtx): (local: number) => void
    css?: string
  } = {
    type: 'plugin',
    needs: (b) => plugin.needs?.(b) ?? (b as { at?: number }).at ?? 0,
    mount: (root, b, ctx) => plugin.mount(root, b, ctx),
    css: plugin.css,
  }
  return def as unknown as BlockDef<never>
}

export { PLUGIN_API }
