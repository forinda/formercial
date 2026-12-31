// Which projects may run their custom scenes. A custom scene's HTML, CSS and
// script are code, and projects get shared, so running them is a choice made
// by this user on this machine. It's kept in the user's config folder, never
// next to the projects (a shared folder could ship its own), keyed by the
// workspace and tied to a hash of the custom code, so a pulled change asks
// again.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Project } from '@/core/project/project'
import { FormercialSettings } from '@/core/settings'

type TrustFile = Record<string, Record<string, string>>

export function defaultTrustFile(): string {
  const { trustFile } = FormercialSettings.get()
  if (trustFile) return trustFile
  const config = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config')
  return join(config, 'formercial', 'trust.json')
}

/**
 * A hash of every piece of code a project carries, or null if it carries none.
 *
 * Custom scenes and plugins both run in the page, so both are covered here. A
 * plugin added or changed moves the hash, so the project needs trusting again:
 * it must not be possible to inherit a trust decision made about different code.
 */
export function customHash(project: Project): string | null {
  const custom = project.scenes.filter((s) => s.kind === 'custom')
  const plugins = project.plugins ?? []
  if (custom.length === 0 && plugins.length === 0) return null
  const scenes = custom.map((s) => (s.kind === 'custom' ? [s.id, s.html, s.css, s.script] : []))
  // A project with no plugins hashes exactly as it did before they existed, so
  // nobody is asked to trust again for a feature they are not using.
  //
  // With plugins, the blocks that use them are hashed too, not only the scripts.
  // A script is the code, but its props are what the code acts on: a plugin whose
  // author wrote `fetch(b.props.url)` is doing what it was trusted to do, and
  // changing that url changes where a trusted plugin reaches. Covering the props
  // means a pulled change asks again; edits made here keep trust through
  // keepTrust, so the user's own work does not.
  const uses = plugins.length
    ? project.scenes.flatMap((s) =>
        s.kind === 'blocks'
          ? s.blocks
              .filter((b) => b.type === 'plugin')
              .map((b) => [s.id, (b as { use: string }).use, (b as { props: unknown }).props])
          : [],
      )
    : []
  const code =
    plugins.length === 0
      ? scenes
      : { scenes, plugins: plugins.map((p) => [p.use, p.api, p.script]), uses }
  return createHash('sha256').update(JSON.stringify(code)).digest('hex')
}

/** `workspace` names where the projects are: an absolute folder, or `s3:<bucket>`. */
export type Trust = ReturnType<typeof createTrust>

export function createTrust(opts: { workspace: string; file?: string }) {
  const file = opts.file ?? defaultTrustFile()
  const read = async (): Promise<TrustFile> => {
    try {
      return JSON.parse(await readFile(file, 'utf8'))
    } catch {
      return {}
    }
  }
  return {
    /** A project with no custom scenes needs no trust. */
    async isTrusted(slug: string, project: Project): Promise<boolean> {
      const hash = customHash(project)
      return hash === null || (await read())[opts.workspace]?.[slug] === hash
    },
    async set(slug: string, project: Project, trusted: boolean): Promise<void> {
      const all = await read()
      const mine = (all[opts.workspace] ??= {})
      const hash = customHash(project)
      if (trusted && hash) mine[slug] = hash
      else delete mine[slug]
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, `${JSON.stringify(all, null, 2)}\n`, { mode: 0o600 })
    },
  }
}
