// Wiring a workspace to its undo history. Kept apart from `workspace.ts` so that
// importing a workspace does not pull in a database: the history is backed by
// SQLite, and the headless renderer has no use for it.
import { FormercialSettings } from '@/core/settings'
import type { Files } from './files'
import { historyFileFor, openHistory } from './history'
import { createWorkspace } from './workspace'

/** A workspace with its undo history, kept beside the projects in `root`. */
export function openWorkspace(storage: Files, at: { cwd: string; root: string }) {
  const file = historyFileFor(at.cwd, at.root, FormercialSettings.get().historyFile)
  return createWorkspace(storage, { history: openHistory(file) })
}
