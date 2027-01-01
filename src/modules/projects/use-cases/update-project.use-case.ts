import { Inject, Service } from '@forinda/kickjs'
import type { Project } from '@/core/project/project'
import { customHash, type Trust } from '@/core/storage/trust'
import type { Workspace } from '@/core/storage/workspace'
import { ProjectEvents } from '../services/project-events.service'
import { ProjectHistory } from '../services/project-history.service'
import { TRUST, WORKSPACE } from '../tokens'

@Service()
export class UpdateProjectUseCase {
  constructor(
    @Inject(WORKSPACE) private readonly ws: Workspace,
    @Inject(TRUST) private readonly trust: Trust,
    private readonly history: ProjectHistory,
    private readonly events: ProjectEvents,
  ) {}

  async execute(input: {
    slug: string
    project: Project
    baseVersion: string
    from: 'agent' | 'editor' | 'app'
  }) {
    const { slug, from } = input
    // Your own edits in the editor keep a trusted project trusted. Anything
    // else, like an agent's tool call or a pulled change, needs trusting again.
    //
    // Keeping trust needs trust to have been given. A project carrying no code
    // has no hash, and counts as trusted because there is nothing to run — so
    // without the first check, saving the project's first custom scene or plugin
    // would carry that vacuous trust onto real code and run it with nobody ever
    // having been asked. Code already trusted still survives editing here.
    const before = await this.ws.read(slug).catch(() => null)
    const keepTrust =
      from === 'editor' && before && customHash(before.project) !== null
        ? await this.trust.isTrusted(slug, before.project)
        : false
    const { version } = await this.ws.write(slug, input.project, input.baseVersion, from)
    const saved = (await this.ws.read(slug)).project
    if (keepTrust) await this.trust.set(slug, saved, true)
    const trusted = await this.trust.isTrusted(slug, saved)
    this.events.emit(slug, 'project-changed', { version })
    // What will not run, and why, said plainly rather than left to be inferred
    // from `trusted: false`. An agent that has just written a custom scene has
    // no other way to learn that the thing it wrote is a placeholder until
    // somebody reads it.
    const code = trusted
      ? undefined
      : {
          parts: await this.trust.standing(slug, saved),
          note: 'This project carries code — a custom scene or a plugin of its own. It is drawn as a placeholder, and renders are refused, until the user reads it and presses "Trust and run them" in the editor.',
        }
    return {
      version,
      trusted,
      ...(code ? { code } : {}),
      history: await this.history.state(slug),
    }
  }
}
