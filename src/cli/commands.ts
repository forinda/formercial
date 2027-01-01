// Every command that does not need the app, with no front door attached.
//
// `kick formercial …` and the published `formercial` bin both call these: one
// implementation, two front doors. Nothing here imports a CLI framework, so the
// bin can parse its own arguments with node:util and the plugin can keep
// commander — which is what lets a published package drop both.
import { existsSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FORMATS, slugFrom, starterProject, type Format } from '@/core/project/project'
import { MIN_TEXT_PX, smallText, type SmallText } from '@/core/project/doodle-layout'
import {
  createRegistry,
  alignerReport,
  driverReport,
  firstAligner,
  voiceReport,
  type FormercialConfig,
} from '@/core/render/registry'
import { renderProject } from '@/core/render/render-project'
import { FormercialSettings, checkFps } from '@/core/settings'
import { createTrust } from '@/core/storage/trust'
import { diskFiles } from '@/core/storage/disk'
import { createWorkspace, type Workspace } from '@/core/storage/workspace'
import type { Check } from '@/core/voice/provider'
import { clipLengths, voiceProject } from '@/core/voice/voice-project'
import { fromPreset, storePresetFonts } from '@/presets'
import { PLAYER_BUNDLE, servePage } from '@/render/serve'

/** One line per doodle whose words are too small to read in a format. */
export const smallTextLines = (found: SmallText[]) =>
  found.map(
    (f) =>
      `${f.scene} block ${f.block + 1} (${f.format}): "${f.text.slice(0, 40)}" draws at ${f.px}px, under ${MIN_TEXT_PX}px`,
  )

/** A slug under the projects folder, or a path to a project folder. */
export function resolveProject(arg: string, projectRoot: string): { root: string; slug: string } {
  const asPath = isAbsolute(arg) ? arg : resolve(projectRoot, arg)
  if (
    arg.includes('/') ||
    (existsSync(asPath) &&
      statSync(asPath).isDirectory() &&
      existsSync(join(asPath, 'project.json')))
  ) {
    return { root: dirname(asPath), slug: basename(asPath) }
  }
  const root = resolve(projectRoot, FormercialSettings.get().projects)
  return { root, slug: arg }
}

/**
 * The page's bundle: beside this file when it was installed from npm, under the
 * working directory in a checkout, and built there if it is missing.
 *
 * Installed, dist/headless/bin.js sits next to dist/render/player.js, and the
 * working directory is wherever the project is — which is not the package.
 */
export function pageBundle(projectRoot: string): string {
  const shipped = fileURLToPath(new URL('../render/player.js', import.meta.url))
  if (existsSync(shipped)) return shipped
  const built = join(projectRoot, PLAYER_BUNDLE)
  if (existsSync(built)) return built
  // A checkout with the page not built yet: build it rather than say so.
  // Stderr, because stdout is carrying progress lines.
  const made = spawnSync('pnpm', ['exec', 'vite', 'build', '--config', 'vite.render.config.ts'], {
    cwd: projectRoot,
    stdio: ['ignore', process.stderr, process.stderr],
  })
  if (made.status !== 0 || !existsSync(built))
    throw new Error(`couldn't build the render page (${PLAYER_BUNDLE})`)
  return built
}

/**
 * Serve the render page itself, without the app behind it.
 *
 * A render needs three things from a server: the page, the page's bundle, and
 * the project's own files.
 */
export async function startPage(
  projectRoot: string,
  root: string,
  slug: string,
  ws: Workspace,
): Promise<{ origin: string; stop(): void }> {
  const script = pageBundle(projectRoot)
  const { project } = await ws.read(slug)
  const clips = Object.fromEntries(
    Object.entries(await clipLengths(ws, slug, project)).flatMap(([id, c]) => (c ? [[id, c]] : [])),
  )
  const trusted = await createTrust({ workspace: root }).isTrusted(slug, project)
  const served = await servePage(slug, {
    script,
    files: join(root, slug),
    data: (format) =>
      format in FORMATS
        ? { slug, project, clips, format: format as Format, trusted, files: `/p/${slug}/file` }
        : undefined,
  })
  return { origin: served.origin, stop: () => void served.stop() }
}

/** One line per driver or voice, and what the whole picture means. */
export function doctorReport(
  drivers: { name: string; check: Check }[],
  voices: { name: string; check: Check }[],
  aligners: { name: string; check: Check }[] = [],
): { lines: string[]; canRender: boolean } {
  const say = ({ name, check }: { name: string; check: Check }) =>
    `  ${name.padEnd(20)} ${check.ok ? 'ready' : `missing: ${check.missing.join(', ')}`}`
  const canRender = drivers.some((d) => d.check.ok)
  const canSpeak = voices.some((v) => v.check.ok)
  return {
    canRender,
    lines: [
      'Render drivers',
      ...drivers.map(say),
      'Voices',
      ...voices.map(say),
      // Listed apart from the rest because nothing here stops a render. An
      // aligner only makes a recording's captions exact; without one the
      // words are placed from where the speech is, which is close.
      ...(aligners.length ? ['Aligners (optional)', ...aligners.map(say)] : []),
      '',
      !canRender
        ? 'No render driver can run here: a render would fail at the first frame.'
        : canSpeak
          ? 'Everything a render needs is here.'
          : 'Renders will work; new voice lines will not, so a project renders with the clips it already has.',
    ],
  }
}

/** What a command needs from whoever called it. */
export interface CliContext {
  /** The folder paths are read against: the working directory. */
  projectRoot: string
  log(line: string): void
  config: FormercialConfig
}

/**
 * The commands, bound to a context.
 *
 * A project folder is opened as a workspace with no history: SQLite, a database
 * client and a schema are an editor feature, and none of these commands is one.
 */
export function commands(ctx: CliContext) {
  const registry = createRegistry(ctx.config)
  const open = (arg: string) => {
    const { root, slug } = resolveProject(arg, ctx.projectRoot)
    return { root, slug, ws: createWorkspace(diskFiles({ root })) }
  }

  return {
    async create(name: string, opts: { preset?: string } = {}) {
      const { root, slug, ws } = open(slugFrom(name))
      const { voice } = FormercialSettings.get()
      await ws.write(
        slug,
        opts.preset ? fromPreset(opts.preset, name, voice) : starterProject(name, voice),
        null,
        'cli',
      )
      if (opts.preset) await storePresetFonts(ws, slug, opts.preset)
      ctx.log(`Created ${join(root, slug).replace(`${ctx.projectRoot}/`, '')}/project.json`)
    },

    async voice(arg: string) {
      const { slug, ws } = open(arg)
      const provider = registry.voices.get('edge-tts')!
      const check = await provider.check()
      if (!check.ok) throw new Error(`${provider.name} can't run here: ${check.missing.join(', ')}`)
      const clips = await voiceProject(ws, slug, provider, {
        onProgress: (done, total) => ctx.log(`voice ${done}/${total}`),
        aligner: await firstAligner(registry),
      })
      ctx.log(`${Object.values(clips).filter(Boolean).length} scene(s) voiced`)
    },

    async render(
      arg: string,
      opts: {
        format?: string
        driver?: string
        fps?: string
        seconds?: string
        origin?: string
      } = {},
    ) {
      const { root, slug, ws } = open(arg)
      const driverName = opts.driver ?? FormercialSettings.get().driver
      const driver = registry.drivers.get(driverName)
      if (!driver)
        throw new Error(`no render driver "${driverName}" (the drivers command lists them)`)
      // Before anything is read, voiced or staged: ffmpeg, ffprobe and Chromium
      // are not npm dependencies, and without them a render fails at the first
      // frame rather than the first second.
      const check = await driver.check()
      if (!check.ok)
        throw new Error(
          `${driver.name} can't run here: ${check.missing.join(', ')} (run "formercial doctor" for the full picture)`,
        )
      const fps = opts.fps === undefined ? FormercialSettings.get().fps : checkFps(opts.fps)
      const { project } = await ws.read(slug)
      if (!(await createTrust({ workspace: root }).isTrusted(slug, project))) {
        throw new Error(
          `${slug} has custom scenes you haven't trusted: open it in the app (kick formercial preview ${arg}) and trust it first`,
        )
      }
      const wanted = opts.format ?? 'all'
      const formats = (wanted === 'all' ? project.formats : [wanted]) as Format[]
      if (!formats.every((f) => f in FORMATS)) throw new Error('--format is 16:9, 9:16, 1:1 or all')
      for (const line of smallTextLines(smallText(project, formats))) ctx.log(`small text: ${line}`)
      const voice = registry.voices.get('edge-tts')!
      const canVoice = (await voice.check()).ok
      if (!canVoice) ctx.log('edge-tts not found: rendering with the clips already made')
      const aligner = await firstAligner(registry)
      // Before the page is served, not after: startPage bakes the clips it
      // reads into the page the browser draws from, so a recording aligned
      // after that point would have had its old estimated word times burned
      // into this render and only the next one would show the real ones.
      if (canVoice || aligner)
        await voiceProject(ws, slug, canVoice ? voice : undefined, { aligner })
      const app = opts.origin
        ? { origin: opts.origin, stop() {} }
        : await startPage(ctx.projectRoot, root, slug, ws)
      try {
        for (const format of formats) {
          const out = await renderProject({
            ws,
            slug,
            format,
            driver,
            fps,
            seconds: opts.seconds ? Number(opts.seconds) : undefined,
            origin: app.origin,
            voice: canVoice ? voice : undefined,
            // Optional by design: without one a recording's words are placed
            // from where its speech is, and the render is otherwise the same.
            aligner,
            onProgress: (p) =>
              p.phase === 'frames' &&
              p.frames &&
              ctx.log(`${format} ${Math.round(((p.frame ?? 0) / p.frames) * 100)}%`),
          })
          ctx.log(`${format}: ${join(root, slug, out.mp4)}`)
        }
      } finally {
        app.stop()
      }
    },

    async check(arg: string) {
      const { slug, ws } = open(arg)
      const lines = smallTextLines(smallText((await ws.read(slug)).project))
      for (const line of lines) ctx.log(line)
      ctx.log(
        lines.length ? `${lines.length} doodle(s) with small text` : 'all doodle text reads fine',
      )
    },

    /**
     * What this machine can and cannot do, before anyone waits on a render.
     *
     * ffmpeg, ffprobe, Chromium and edge-tts are not npm dependencies and
     * cannot be: a render without them fails at the first frame. Every driver
     * and voice provider already says what it needs and how to get it — this
     * asks all of them and prints the answers together. False when nothing can
     * render, so a setup script can act on it.
     */
    async doctor(): Promise<boolean> {
      const report = doctorReport(
        await driverReport(registry),
        await voiceReport(registry),
        await alignerReport(registry),
      )
      for (const line of report.lines) ctx.log(line)
      return report.canRender
    },

    async drivers() {
      for (const { name, check } of await driverReport(registry)) {
        ctx.log(`${name.padEnd(20)} ${check.ok ? 'ready' : `missing: ${check.missing.join(', ')}`}`)
      }
    },
  }
}
