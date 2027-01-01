// Formercial's own configuration: one zod schema, read straight from the
// environment.
//
// It used to be a kickjs section, which put the whole application framework on
// the headless renderer's dependency list for one import — core/render and
// core/storage both read settings, so nothing below them could shed it. The
// schema is unchanged and still the source of truth; src/config/settings.ts
// declares it to the app, so startup validation and `kick env example` are as
// they were, and settings-parity.test.ts holds the two readings to the same
// answers.
import { readFileSync } from 'node:fs'
import { z } from 'zod'

const fps = z.coerce.number().int().min(1).max(60)

export const FormercialSchema = z
  .object({
    projects: z.string().min(1).default('projects').describe('Folder holding the projects'),
    trustFile: z
      .string()
      .optional()
      .describe(
        'Where trust for custom scenes is kept, outside the projects folder; default ~/.config/formercial/trust.json',
      ),
    historyFile: z
      .string()
      .optional()
      .describe('Where project history is kept; default under .formercial/, which git ignores'),
    voice: z.string().min(1).default('en-US-AvaNeural').describe('Voice for new projects'),
    fps: fps.default(30).describe('Render frame rate unless a render asks for another, 1 to 60'),
    subframes: z.coerce
      .number()
      .int()
      .min(1)
      .max(8)
      .default(1)
      .describe(
        'Frames captured per delivered frame and averaged into it, for motion blur. 1 is off; each step above costs that many times the capture time',
      ),
    driver: z
      .string()
      .min(1)
      .default('chromium-ffmpeg')
      .describe('Render driver unless a render asks for another'),
    // vite.config.ts reads this one itself: it loads before the app does.
    render: z
      .stringbool()
      .default(false)
      .describe('Set by kick formercial render on its own server: no hot reload'),
  })
  .describe('Where projects live, and defaults for new projects and renders')

export type FormercialValues = z.infer<typeof FormercialSchema>

/** `historyFile` is FORMERCIAL_HISTORY_FILE, as kickjs would name it. */
const envName = (key: string) =>
  `FORMERCIAL_${key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}`

const KEYS = Object.keys(FormercialSchema.shape) as (keyof FormercialValues)[]

/**
 * A variable's value: the variable itself, or the contents of the file named by
 * `<NAME>_FILE` — how a secret is given to a container without putting it in
 * the environment. kickjs reads both, so this does too.
 */
function valueOf(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const direct = env[name]
  if (direct !== undefined) return direct
  const file = env[`${name}_FILE`]
  if (file === undefined) return undefined
  try {
    return readFileSync(file, 'utf8').trim()
  } catch {
    return undefined
  }
}

let cached: FormercialValues | undefined

/** The section, with the handful of methods this app actually used. */
export const FormercialSettings = {
  prefix: 'FORMERCIAL',
  envNames: KEYS.map((key) => envName(key)) as readonly string[],

  /** Parse the section from `env` afresh. Throws, naming the variable. */
  load(env: NodeJS.ProcessEnv = process.env): FormercialValues {
    const raw: Record<string, unknown> = {}
    for (const key of KEYS) {
      const value = valueOf(env, envName(key))
      if (value !== undefined) raw[key] = value
    }
    const parsed = FormercialSchema.safeParse(raw)
    if (!parsed.success) {
      const problems = parsed.error.issues.map(
        (i) => `${envName(String(i.path[0] ?? ''))}: ${i.message}`,
      )
      throw new Error(`FORMERCIAL settings are invalid — ${problems.join('; ')}`)
    }
    return parsed.data
  },

  /** The section's value, read once. */
  get(): FormercialValues {
    cached ??= this.load()
    return cached
  },

  /** For a test that sets the environment after something has already read it. */
  reset() {
    cached = undefined
  },
}

/** A frame rate from a request or a flag. */
export function checkFps(value: unknown): number {
  const parsed = fps.safeParse(value)
  if (!parsed.success) throw new Error('fps is a whole number from 1 to 60')
  return parsed.data
}
