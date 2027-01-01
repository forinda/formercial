// `kick formercial …`: make, voice and render commercials without opening the
// app. Registered in kick.config.ts; add your own commands next to it with
// another defineCliPlugin.
//
// The commands that do not need the app live in commands.ts, which the
// published `formercial` bin calls too. What is left here is this front door's
// wiring, and the commands that do need the app: history, rollback, name,
// preview and mcp.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { defineCliPlugin, type KickCliPlugin } from '@forinda/kickjs-cli'
import type { FormercialConfig } from '@/core/render/registry'
import { FormercialSettings } from '@/core/settings'
import { diskFiles } from '@/core/storage/disk'
import { openWorkspace } from '@/core/storage/open'
import { presets } from '@/presets'
import { commands, resolveProject, smallTextLines, startPage } from './commands'
import { reserveNpm } from './reserve-npm'

export { resolveProject, smallTextLines }

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createServer()
    s.once('error', fail)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => ok(port))
    })
  })

/** Start `kick dev` on a free port so a driver has a render page to open. */
async function startApp(
  projectRoot: string,
  projects: string,
): Promise<{ origin: string; stop(): void }> {
  const port = await freePort()
  const child: ChildProcess = spawn('pnpm', ['exec', 'kick', 'dev'], {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: String(port),
      FORMERCIAL_PROJECTS: projects,
      FORMERCIAL_RENDER: '1',
    },
    stdio: 'ignore',
  })
  const origin = `http://127.0.0.1:${port}`
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`kick dev exited ${child.exitCode}`)
    const up = await fetch(`${origin}/api/v1/drivers`).then(
      (r) => r.ok,
      () => false,
    )
    if (up) return { origin, stop: () => child.kill('SIGINT') }
    await new Promise((r) => setTimeout(r, 500))
  }
  child.kill('SIGINT')
  throw new Error("the app didn't start within 60s")
}

/**
 * What the built app needs to serve MCP over stdio. stdout is the protocol
 * stream, so nothing but warnings may be logged (those go to stderr). The port
 * serves the render page; the session secret only has to exist for this run.
 */
export function mcpEnv(opts: {
  port: number
  projects: string
  env: NodeJS.ProcessEnv | Record<string, string | undefined>
}): Record<string, string | undefined> {
  return {
    ...opts.env,
    KICK_MCP_STDIO: '1',
    NODE_ENV: 'production',
    PORT: String(opts.port),
    APP_URL: `http://localhost:${opts.port}`,
    // Always its own: a .env may hold the dev default, which production refuses.
    SESSION_SECRET: randomBytes(32).toString('hex'),
    FORMERCIAL_PROJECTS: opts.projects,
    LOG_LEVEL: 'warn',
  }
}

export function formercialCliPlugin(config: FormercialConfig): KickCliPlugin {
  return defineCliPlugin({
    name: 'formercial',
    register(program, ctx) {
      const cmd = commands({ projectRoot: ctx.projectRoot, log: ctx.log, config })
      /** A project folder as a workspace, with the history these commands need. */
      const open = (arg: string) => {
        const { root, slug } = resolveProject(arg, ctx.projectRoot)
        return {
          root,
          slug,
          ws: openWorkspace(diskFiles({ root }), { cwd: ctx.projectRoot, root }),
        }
      }
      const group = program
        .command('formercial')
        .description('Make commercials: new, voice, render, history, rollback, drivers, preview')

      group
        .command('new <name>')
        .description('Create a project: one starter scene, or a preset')
        .option(
          '--preset <id>',
          `start from a preset: ${presets()
            .map((p) => p.id)
            .join(', ')}`,
        )
        .action((name: string, opts: { preset?: string }) => cmd.create(name, opts))

      group
        .command('voice <project>')
        .description('Generate any missing or changed voice lines')
        .action((arg: string) => cmd.voice(arg))

      group
        .command('render <project>')
        .description('Voice, then render each format to renders/')
        .option('--format <format>', '16:9, 9:16, 1:1 or all', 'all')
        .option('--driver <name>', 'render driver (default: FORMERCIAL_DRIVER, or chromium-ffmpeg)')
        .option('--fps <n>', 'frames per second (default: FORMERCIAL_FPS, or 30)')
        .option('--seconds <n>', 'render only the first N seconds')
        .option('--origin <url>', 'a running app to render from (default: serve the page)')
        .action(
          (
            arg: string,
            opts: {
              format: string
              driver?: string
              fps?: string
              seconds?: string
              origin?: string
            },
          ) => cmd.render(arg, opts),
        )

      group
        .command('check <project>')
        .description("List doodle words too small to read in any of the project's formats")
        .action((arg: string) => cmd.check(arg))

      group
        .command('drivers')
        .description('List render drivers and what each one needs')
        .action(() => cmd.drivers())

      group
        .command('doctor')
        .description('Check what a render needs here: ffmpeg, ffprobe, Chromium, edge-tts')
        .action(async () => void (await cmd.doctor()))

      group
        .command('history <project>')
        .description('List the steps a project has been through')
        .action(async (arg: string) => {
          const { slug, ws } = open(arg)
          if (!ws.history) throw new Error("history is off: SQLite couldn't start")
          await ws.remember(slug, await ws.getFile(slug, 'project.json'), 'outside')
          const current = (await ws.history.head(slug))?.id
          for (const r of await ws.history.list(slug)) {
            const when = new Date(r.createdAt).toLocaleString('sv-SE')
            const name = r.label ? ` [${r.label}]` : ''
            ctx.log(
              `${r.id === current ? '*' : ' '} ${String(r.id).padStart(5)}  ${when}  ${r.source.padEnd(8)} ${r.summary}${name}`,
            )
          }
        })

      group
        .command('rollback <project> <step>')
        .description('Put a project back to a step from history; the steps after it are kept')
        .action(async (arg: string, step: string) => {
          const { slug, ws } = open(arg)
          await ws.restore(slug, Number(step))
          ctx.log(`${slug} is back at step ${step}`)
        })

      group
        .command('name <project> <step> [name]')
        .description('Name a step, like "v1"; leave the name out to clear it')
        .action(async (arg: string, step: string, name?: string) => {
          const { slug, ws } = open(arg)
          if (!ws.history) throw new Error("history is off: SQLite couldn't start")
          await ws.history.setLabel(slug, Number(step), name?.trim() || null)
        })

      group
        .command('preview <project>')
        .description('Start the app and print the editor address')
        .action(async (arg: string) => {
          const { root, slug } = resolveProject(arg, ctx.projectRoot)
          const app = await startApp(ctx.projectRoot, root)
          ctx.log(`Editing ${slug}: ${app.origin}/p/${slug}  (Ctrl+C to stop)`)
          await new Promise<void>((done) => process.once('SIGINT', () => (app.stop(), done())))
        })

      group
        .command('reserve-npm [name]')
        .description(
          "Maintainers: publish a 0.0.0 placeholder so npm's trusted publishing can be set up",
        )
        .option('--dry-run', 'print what would be published and publish nothing')
        .action((name: string | undefined, opts: { dryRun?: boolean }) =>
          reserveNpm({
            ...(name ? { name } : {}),
            dryRun: Boolean(opts.dryRun),
            root: ctx.projectRoot,
            log: ctx.log,
          }),
        )

      group
        .command('mcp')
        .description('Serve the agent tools over stdio, for MCP clients that start the server')
        .action(async () => {
          const entry = join(ctx.projectRoot, 'dist/index.js')
          if (!existsSync(entry)) {
            // Build output goes to stderr: stdout belongs to the protocol.
            const build = spawnSync('pnpm', ['build'], {
              cwd: ctx.projectRoot,
              stdio: ['ignore', process.stderr, process.stderr],
            })
            if (build.status !== 0) throw new Error('pnpm build failed')
          }
          const child = spawn(process.execPath, [entry], {
            cwd: ctx.projectRoot,
            stdio: 'inherit',
            env: mcpEnv({
              port: await freePort(),
              projects: resolve(ctx.projectRoot, FormercialSettings.get().projects),
              env: process.env,
            }) as NodeJS.ProcessEnv,
          })
          for (const signal of ['SIGINT', 'SIGTERM'] as const) {
            process.on(signal, () => child.kill(signal))
          }
          child.on('exit', (code) => process.exit(code ?? 0))
          await new Promise(() => {})
        })
    },
  })
}
