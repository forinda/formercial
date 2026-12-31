// The editor's copy of a project: saves on a short pause, notices when the
// file changed on disk, and never silently overwrites someone else's edit.
import { carriesCode, type Project } from '@/core/project/project'
import type { Clip } from '@/core/project/timeline'

export type Status = 'saved' | 'saving' | 'conflict' | 'error'
export interface SessionState {
  project: Project
  version: string
  clips: Record<string, Clip>
  trusted: boolean
  /** Whether undo and redo have anywhere to go. */
  history?: { undo: boolean; redo: boolean }
  status: Status
  error?: string
}

const SAVE_AFTER = 600

export class ProjectSession {
  state: SessionState
  private dirty = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private listeners = new Set<() => void>()

  constructor(
    readonly slug: string,
    initial: Omit<SessionState, 'status'>,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {
    this.state = { ...initial, status: 'saved' }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private update(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch }
    for (const fn of this.listeners) fn()
  }

  private url = (suffix = '') => `/api/v1/projects/${this.slug}${suffix}`

  set(project: Project) {
    this.dirty = true
    // A project with no code counts as trusted, because there is nothing to run.
    // The server will not carry that onto the project's first custom scene or
    // plugin — and neither does this, or the preview would compile and run it in
    // the seconds before a save says otherwise.
    const gainedCode = !carriesCode(this.state.project) && carriesCode(project)
    this.update({
      project,
      ...(gainedCode ? { trusted: false } : {}),
      status: this.state.status === 'conflict' ? 'conflict' : 'saving',
    })
    if (this.state.status === 'conflict') return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.save(), SAVE_AFTER)
  }

  // One save at a time; the next starts from the version the last one made.
  private saving: Promise<void> = Promise.resolve()

  private save(baseVersion?: string): Promise<void> {
    this.saving = this.saving.then(() => this.put(baseVersion ?? this.state.version))
    return this.saving
  }

  private async put(baseVersion: string) {
    const sent = this.state.project
    let res: Response
    let body: {
      version?: string
      trusted?: boolean
      history?: SessionState['history']
      detail?: string
    }
    try {
      res = await this.fetchFn(this.url(), {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-formercial-editor': '1' },
        body: JSON.stringify({ project: sent, baseVersion }),
      })
      body = await res.json()
    } catch (err) {
      return this.update({ status: 'error', error: `not saved: ${(err as Error).message}` })
    }
    if (res.status === 409) return this.update({ status: 'conflict' })
    if (!res.ok)
      return this.update({ status: 'error', error: body.detail ?? `save failed (${res.status})` })
    // Edits made while this save was on its way are still to be saved.
    this.dirty = this.state.project !== sent
    // And an answer about trust describes the project that was sent, not whatever
    // is on screen now. If an edit since then added the project's first code, the
    // server has not seen it and its "trusted" is not about it — taking the grant
    // would put back the trust `set` just withdrew, and the preview would run it.
    // Same condition as there, and as the server's.
    const grantedForOlder = this.dirty && !carriesCode(sent) && carriesCode(this.state.project)
    this.update({
      version: body.version,
      trusted: grantedForOlder ? false : (body.trusted ?? this.state.trusted),
      history: body.history ?? this.state.history,
      status: this.dirty ? 'saving' : 'saved',
      error: undefined,
    })
  }

  /** Load the file as it is on disk, dropping local edits. */
  async reload() {
    clearTimeout(this.timer)
    const body = await (await this.fetchFn(this.url())).json()
    this.dirty = false
    this.update({
      project: body.project,
      version: body.version,
      clips: body.clips,
      trusted: body.trusted,
      history: body.history,
      status: 'saved',
    })
  }

  /**
   * Undo, redo or restore on the server: unsaved edits go in first, so they're
   * a step too and can be got back.
   */
  async travel(path: string) {
    if (this.state.status === 'conflict') return
    clearTimeout(this.timer)
    if (this.dirty) await this.save()
    await this.saving
    // The save may have just failed: don't move on top of it.
    const { status } = this.state as SessionState
    if (status === 'conflict' || status === 'error') return
    const res = await this.fetchFn(this.url(path), { method: 'POST' })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      return this.update({ status: 'error', error: body.detail ?? `failed (${res.status})` })
    }
    await this.reload()
  }

  /** Keep local edits, replacing whatever is on disk now. */
  async overwrite() {
    const body = await (await this.fetchFn(this.url())).json()
    await this.save(body.version)
  }

  /** The events stream says project.json is now at `version`. */
  async outsideChange(version: string) {
    // Our own save echoes back too: let it land before judging.
    await this.saving
    if (version === this.state.version) return
    if (this.dirty) return this.update({ status: 'conflict' })
    await this.reload()
  }

  /** Re-read clips and trust after voicing, recording or trusting. */
  async refresh() {
    const body = await (await this.fetchFn(this.url())).json()
    this.update({ clips: body.clips, trusted: body.trusted, history: body.history })
  }
}
