// One scene, or one block, at a time.
//
// `update_project` replaces the whole document, which means re-emitting every
// scene to touch one — a fresh chance to corrupt an untouched scene on every
// edit, and no way for two writers to work at once. These are the targeted
// edits: read, change the one thing, check the result, write it with the
// version the caller started from.
import { Inject, Service } from '@forinda/kickjs'
import { checkProject, type Problem } from '@/core/project/check'
import type { Project, Scene } from '@/core/project/project'
import type { Workspace } from '@/core/storage/workspace'
import { WORKSPACE } from '../tokens'
import { UpdateProjectUseCase } from './update-project.use-case'

type Blocks = Extract<Scene, { kind: 'blocks' }>
type Block = Blocks['blocks'][number]

export class EditRefused extends Error {
  constructor(
    message: string,
    readonly problems: Problem[] = [],
  ) {
    super(message)
  }
}

/** An index into a list, as a person would mean it: past the end means the end. */
const place = (at: number | undefined, length: number) =>
  at === undefined ? length : Math.max(0, Math.min(length, Math.trunc(at)))

const moved = <T>(list: T[], from: number, to: number): T[] => {
  const out = [...list]
  const [item] = out.splice(from, 1)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, item!)
  return out
}

@Service()
export class EditProjectUseCase {
  constructor(
    @Inject(WORKSPACE) private readonly ws: Workspace,
    private readonly update: UpdateProjectUseCase,
  ) {}

  /**
   * Apply one change and save it.
   *
   * The whole project is checked after the change, not just the piece: a
   * scene is valid on its own and still names a transition this build does
   * not have, or leaves two scenes sharing an id. And a refused edit writes
   * nothing, so a project is never left half-edited.
   */
  private async edit(
    slug: string,
    baseVersion: string,
    change: (project: Project) => Project,
  ): Promise<{ version: string; trusted: boolean }> {
    const { project } = await this.ws.read(slug)
    const next = change(structuredClone(project) as Project)
    const checked = checkProject(next)
    if (!checked.ok || !checked.project)
      throw new EditRefused('the edit would leave the project invalid', checked.problems)
    const saved = await this.update.execute({
      slug,
      project: checked.project,
      baseVersion,
      from: 'agent',
    })
    return { version: saved.version, trusted: saved.trusted }
  }

  private sceneAt(project: Project, id: string): number {
    const at = project.scenes.findIndex((s) => s.id === id)
    if (at < 0)
      throw new EditRefused(`no scene "${id}"`, [
        { at: 'scenes', message: `the scenes are: ${project.scenes.map((s) => s.id).join(', ')}` },
      ])
    return at
  }

  private blocksOf(project: Project, id: string): { scene: Blocks; at: number } {
    const at = this.sceneAt(project, id)
    const scene = project.scenes[at]!
    if (scene.kind !== 'blocks')
      throw new EditRefused(`scene "${id}" is a custom scene: it has no blocks`)
    return { scene, at }
  }

  addScene(slug: string, baseVersion: string, scene: unknown, at?: number) {
    return this.edit(slug, baseVersion, (project) => {
      const scenes = [...project.scenes]
      scenes.splice(place(at, scenes.length), 0, scene as Scene)
      return { ...project, scenes }
    })
  }

  /**
   * Change a scene, field by field.
   *
   * A patch rather than a replacement, so changing a caption does not mean
   * re-sending every block of the scene — which is the whole-project problem
   * again, one level down.
   */
  updateScene(slug: string, baseVersion: string, id: string, patch: Record<string, unknown>) {
    return this.edit(slug, baseVersion, (project) => {
      const at = this.sceneAt(project, id)
      const scenes = [...project.scenes]
      scenes[at] = { ...scenes[at]!, ...patch } as Scene
      return { ...project, scenes }
    })
  }

  removeScene(slug: string, baseVersion: string, id: string) {
    return this.edit(slug, baseVersion, (project) => {
      const at = this.sceneAt(project, id)
      return { ...project, scenes: project.scenes.filter((_, i) => i !== at) }
    })
  }

  moveScene(slug: string, baseVersion: string, id: string, to: number) {
    return this.edit(slug, baseVersion, (project) => ({
      ...project,
      scenes: moved(project.scenes, this.sceneAt(project, id), to),
    }))
  }

  addBlock(slug: string, baseVersion: string, id: string, block: unknown, at?: number) {
    return this.edit(slug, baseVersion, (project) => {
      const { scene, at: where } = this.blocksOf(project, id)
      const blocks = [...scene.blocks]
      blocks.splice(place(at, blocks.length), 0, block as Block)
      const scenes = [...project.scenes]
      scenes[where] = { ...scene, blocks }
      return { ...project, scenes }
    })
  }

  updateBlock(
    slug: string,
    baseVersion: string,
    id: string,
    index: number,
    patch: Record<string, unknown>,
  ) {
    return this.edit(slug, baseVersion, (project) => {
      const { scene, at: where } = this.blocksOf(project, id)
      const block = scene.blocks[index]
      if (!block)
        throw new EditRefused(
          `scene "${id}" has ${scene.blocks.length} block(s): there is no block ${index}`,
        )
      const blocks = [...scene.blocks]
      blocks[index] = { ...block, ...patch } as Block
      const scenes = [...project.scenes]
      scenes[where] = { ...scene, blocks }
      return { ...project, scenes }
    })
  }

  removeBlock(slug: string, baseVersion: string, id: string, index: number) {
    return this.edit(slug, baseVersion, (project) => {
      const { scene, at: where } = this.blocksOf(project, id)
      if (!scene.blocks[index])
        throw new EditRefused(
          `scene "${id}" has ${scene.blocks.length} block(s): there is no block ${index}`,
        )
      const scenes = [...project.scenes]
      scenes[where] = { ...scene, blocks: scene.blocks.filter((_, i) => i !== index) }
      return { ...project, scenes }
    })
  }

  moveBlock(slug: string, baseVersion: string, id: string, from: number, to: number) {
    return this.edit(slug, baseVersion, (project) => {
      const { scene, at: where } = this.blocksOf(project, id)
      if (!scene.blocks[from])
        throw new EditRefused(
          `scene "${id}" has ${scene.blocks.length} block(s): there is no block ${from}`,
        )
      const scenes = [...project.scenes]
      scenes[where] = { ...scene, blocks: moved(scene.blocks, from, to) }
      return { ...project, scenes }
    })
  }
}
