// Whether a project would be accepted, said in words an agent can act on.
//
// The only way to learn this used to be to write the project and read the
// error off the failure, which means a write per syntax check and a partial
// project left behind when one fails. The schema can answer the same question
// without storing anything.
import type { z } from 'zod'
import { ProjectSchema, type Project } from './project'
import { stageProblems } from '@/player/stage3d/timeline'

/** One thing wrong, where it is wrong, and what would have been accepted. */
export type Problem = {
  /** Dotted path into the project, like `scenes.2.blocks.0.source`. */
  at: string
  message: string
  /** For a field with a fixed set of values: the ones it takes. */
  options?: string[]
}

export type CheckResult = { ok: boolean; problems: Problem[]; project?: Project }

const pathOf = (issue: z.core.$ZodIssue) => issue.path.map(String).join('.')

/**
 * The values an enum would have accepted, when that is what went wrong.
 *
 * A message saying a value is invalid, with no list of the valid ones, sends
 * the reader back to the schema — which is the trip this tool exists to save.
 */
function optionsOf(issue: z.core.$ZodIssue): string[] | undefined {
  if (issue.code !== 'invalid_value') return undefined
  const values = (issue as { values?: unknown[] }).values ?? []
  const names = values.filter((v) => typeof v === 'string' || typeof v === 'number').map(String)
  return names.length ? names : undefined
}

/**
 * Check a project without storing it.
 *
 * Two passes: the schema, and then the checks a schema cannot make — an
 * overlay following an actor nobody placed, a camera told to continue from a
 * scene that has none. The second pass only runs when the first succeeds,
 * because everything in it reads a parsed project.
 */
export function checkProject(value: unknown): CheckResult {
  const parsed = ProjectSchema.safeParse(value)
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map((issue) => ({
        at: pathOf(issue) || '(the project)',
        message: issue.message,
        ...(optionsOf(issue) ? { options: optionsOf(issue) } : {}),
      })),
    }
  }
  const project = parsed.data
  const problems: Problem[] = []
  project.scenes.forEach((scene, s) => {
    if (scene.kind !== 'blocks') return
    scene.blocks.forEach((block, b) => {
      if (block.type !== 'stage3d') return
      for (const said of stageProblems(block))
        problems.push({ at: `scenes.${s}.blocks.${b}`, message: said })
    })
  })
  // A project that parses but has a stage nobody can draw is not ok: it would
  // render, and the thing the author asked for would silently not be there.
  return { ok: problems.length === 0, problems, project }
}
