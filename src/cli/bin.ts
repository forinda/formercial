// `formercial …`, the published front door: project JSON in, MP4 out.
//
// It parses its own arguments with node:util rather than a CLI library, so the
// package needs neither @forinda/kickjs-cli nor a kick.config.ts in the folder
// it runs in — both of which a published package cannot assume. The commands
// are the same ones `kick formercial …` runs; only the parsing differs.
//
// The shebang is added by the build, not kept here: this file is TypeScript
// and is never the thing that runs.
//
// What is not here is what needs the app: history, rollback, name, preview and
// the MCP server. Clone the repo for those, which the error below says.
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { commands } from './commands'

/** Commands the app is not needed for, and what each takes. */
const USAGE = `formercial — render a project folder to MP4

Needs on the machine, none of them npm packages: ffmpeg, ffprobe, Chromium
(CHROME, or npx playwright install chromium-headless-shell) and, for voice,
edge-tts. "formercial doctor" says which are missing.

  formercial new <name> [--preset <id>]       Create a project
  formercial voice <project>                  Generate missing voice lines
  formercial render <project> [options]       Voice, then render to renders/
  formercial check <project>                  List doodle text too small to read
  formercial drivers                          List render drivers and what they need
  formercial doctor                           Check ffmpeg, Chromium and edge-tts

Render options
  --format <16:9|9:16|1:1|all>   Which formats to render (default: all)
  --driver <name>                Render driver (default: FORMERCIAL_DRIVER)
  --fps <n>                      Frames per second (default: FORMERCIAL_FPS, or 30)
  --seconds <n>                  Render only the first N seconds
  --origin <url>                 Render from a running app instead of serving the page

<project> is a path to a project folder, or a name under FORMERCIAL_PROJECTS.

The editor, project history and the agent tools live in the repository, not in
this package: clone github.com/forinda/formercial for those.
`

/** The commands the app is needed for, named so the error can say what to do. */
const IN_THE_REPO = ['history', 'rollback', 'name', 'preview', 'mcp', 'app', 'dev', 'edit']

export async function run(argv: string[], log = console.log): Promise<number> {
  const [name, ...rest] = argv
  if (!name || name === '--help' || name === '-h' || name === 'help') {
    log(USAGE)
    return name ? 0 : 1
  }
  if (IN_THE_REPO.includes(name)) {
    log(`"${name}" needs the editor, which is in the repository rather than this package.`)
    log('Clone github.com/forinda/formercial and run `kick formercial ' + name + '` there.')
    return 1
  }
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      preset: { type: 'string' },
      format: { type: 'string' },
      driver: { type: 'string' },
      fps: { type: 'string' },
      seconds: { type: 'string' },
      origin: { type: 'string' },
    },
  })
  // No extra drivers or voices: the registry's built-ins are what this package
  // ships. A checkout of the repository adds its own through kick.config.ts.
  const cmd = commands({ projectRoot: process.cwd(), log, config: {} })
  const first = () => {
    if (!positionals[0]) throw new Error(`${name} needs a project`)
    return positionals[0]
  }
  switch (name) {
    case 'new':
      await cmd.create(first(), { preset: values.preset })
      return 0
    case 'voice':
      await cmd.voice(first())
      return 0
    case 'render':
      await cmd.render(first(), values)
      return 0
    case 'check':
      await cmd.check(first())
      return 0
    case 'drivers':
      await cmd.drivers()
      return 0
    // Non-zero when nothing can render: a setup script can act on it.
    case 'doctor':
      return (await cmd.doctor()) ? 0 : 1
    default:
      log(`No command "${name}".\n`)
      log(USAGE)
      return 1
  }
}

/**
 * Whether this file is what was run, rather than imported by the test beside it.
 *
 * Through the real path: installed from npm, what runs is node_modules/.bin
 * /formercial, a symbolic link to this file, so comparing the two paths as
 * given says no and the bin does nothing at all.
 */
const wasRun = () => {
  const argv = process.argv[1]
  if (!argv) return false
  try {
    return realpathSync(argv) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (wasRun()) {
  try {
    process.exitCode = await run(process.argv.slice(2))
  } catch (err) {
    console.error(`formercial: ${(err as Error).message}`)
    process.exitCode = 1
  }
}
