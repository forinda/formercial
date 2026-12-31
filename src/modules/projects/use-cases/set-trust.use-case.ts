import { Inject, Service } from '@forinda/kickjs'
import type { Trust } from '@/core/storage/trust'
import type { Workspace } from '@/core/storage/workspace'
import { TRUST, WORKSPACE } from '../tokens'

/** The project changed between being shown and being trusted. */
export class TrustMovedOn extends Error {
  constructor(readonly version: string) {
    super('this project changed since it was shown: reload it and look again before trusting')
  }
}

@Service()
export class SetTrustUseCase {
  constructor(
    @Inject(WORKSPACE) private readonly ws: Workspace,
    @Inject(TRUST) private readonly trust: Trust,
  ) {}

  /**
   * Records a trust decision, against the code the user was actually shown.
   *
   * `version` is the one the editor was displaying. Trust is stored as a hash of
   * the project on disk, so without it a decision made about one piece of code
   * could be recorded against another that arrived in between — a pulled change,
   * or another window saving. A mismatch is refused and the editor reloads and
   * asks again, rather than silently authorising something unread.
   */
  async execute(slug: string, trusted: boolean, version?: string) {
    const read = await this.ws.read(slug)
    if (trusted && read.version !== version) {
      throw new TrustMovedOn(read.version)
    }
    await this.trust.set(slug, read.project, trusted)
  }
}
