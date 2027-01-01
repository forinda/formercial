// `kick formercial reserve-npm`: publish a 0.0.0 placeholder, so npm's
// trusted-publisher rule can be set on the package before the first real
// release. npm only offers that rule on a package that already exists, and
// .github/workflows/publish.yml publishes with provenance from a tag — which
// leaves the very first publish with nowhere to come from. This is it, run
// once by a maintainer who is logged in to npm.
//
// It lives here and not in commands.ts on purpose: commands.ts is what the
// published `formercial` bin carries, and reserving this repository's own name
// is of no use to anyone who installed the package.
//
// After it runs: npmjs.com → the package → Settings → Trusted publisher →
// GitHub Actions, repository forinda/formercial, workflow publish.yml,
// environment npm. The NPM_TOKEN secret can go away once that is in place.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const REPO = 'forinda/formercial'

/**
 * The public registry, whatever `npm config` says on the machine running this.
 * A placeholder published to a private registry reserves nothing.
 */
export const REGISTRY = 'https://registry.npmjs.org/'

/** Why this name cannot be reserved, or undefined if it can. */
export function nameProblem(name: string | undefined): string | undefined {
  if (!name) return 'no name: package.json has none, and none was given'
  if (name.startsWith('@')) {
    const slash = name.indexOf('/')
    if (slash < 0) return `not a package name: ${name}`
    const [scope, rest] = [name.slice(1, slash), name.slice(slash + 1)]
    if (!/^[a-z0-9-]+$/.test(scope) || !/^[a-z0-9-]+$/.test(rest))
      return `not a package name: ${name}`
    return undefined
  }
  return /^[a-z0-9-]+$/.test(name) ? undefined : `not a package name: ${name}`
}

/** Flags that pin the publish to npm itself, including for a scoped name. */
export function registryArgs(name: string): string[] {
  const scope = name.startsWith('@') ? name.slice(0, name.indexOf('/')) : undefined
  return [`--registry=${REGISTRY}`, ...(scope ? [`--${scope}:registry=${REGISTRY}`] : [])]
}

/**
 * The placeholder manifest: enough to publish, nothing anyone could use.
 *
 * The licence is passed in rather than written here, the way
 * scripts/pack-headless.mjs takes it from package.json. A placeholder that
 * names the wrong one is a licence claim about this project, published under
 * its name, that nobody would think to check again.
 */
export function placeholder(name: string, license: string) {
  return {
    name,
    version: '0.0.0',
    description: `Placeholder: the first release is published from https://github.com/${REPO}`,
    license,
    repository: { type: 'git', url: `git+https://github.com/${REPO}.git` },
  }
}

/** What asking npm about a name produced. */
export type Lookup = { status: number | null; stdout: string; stderr: string }

/**
 * Whether the name is on npm, asked through npm so the question carries the
 * maintainer's credentials.
 *
 * An anonymous GET of the registry was the obvious way to do this and it is
 * wrong: a private scoped package answers 404 to a request with no token, so a
 * name that is taken reads as free. `npm publish` would not then refuse it —
 * 0.0.0 is a version that package does not have — and the placeholder would
 * land inside it and become its `latest`.
 *
 * Only two answers are accepted: npm found it, or npm said E404. Anything else
 * — a network failure, a proxy, an expired token — is ambiguous, and ambiguous
 * refuses rather than publishes.
 */
export function onNpm(name: string, ask: (name: string) => Lookup = npmView): boolean {
  const out = ask(name)
  if (out.status === 0) return true
  if (/\bE404\b/.test(out.stderr)) return false
  throw new Error(
    `npm could not say whether ${name} exists:\n${out.stderr.trim() || out.stdout.trim()}`,
  )
}

function npmView(name: string): Lookup {
  const out = spawnSync('npm', ['view', name, 'version', '--json', ...registryArgs(name)], {
    encoding: 'utf8',
  })
  if (out.error) throw out.error
  return { status: out.status, stdout: out.stdout ?? '', stderr: out.stderr ?? '' }
}

/** What `npm publish` is run with, so a test can read it without publishing. */
export function publishArgs(name: string, dryRun: boolean): string[] {
  return [
    'publish',
    '--access',
    'public',
    // Publishing runs nothing; there is nothing in a placeholder to run.
    '--ignore-scripts',
    ...registryArgs(name),
    // Said either way, never left to the environment: npm reads dry-run from
    // npm_config_dry_run too, so omitting the flag for a real run can leave
    // npm in dry-run mode while this command reports the name as reserved.
    dryRun ? '--dry-run' : '--dry-run=false',
  ]
}

export async function reserveNpm(opts: {
  /** The name to reserve. Left out: whatever package.json calls this project. */
  name?: string
  dryRun: boolean
  /** The repository root: where package.json and LICENSE are read from. */
  root: string
  log: (message: string) => void
  /** How to ask npm whether the name exists. Defaults to `npm view`. */
  ask?: (name: string) => Lookup
  publish?: (args: string[], cwd: string) => void
}): Promise<void> {
  const repo = JSON.parse(readFileSync(join(opts.root, 'package.json'), 'utf8')) as {
    name?: string
    license?: string
  }
  const name = opts.name ?? repo.name
  if (!repo.license) throw new Error('package.json has no license: nothing to publish under')

  const problem = nameProblem(name)
  if (problem) throw new Error(problem)

  // Never over a package that exists: a 0.0.0 placeholder would land on the
  // default tag and become a real package's newest version.
  if (onNpm(name!, opts.ask)) throw new Error(`${name} is already on npm: nothing to reserve.`)

  const publish =
    opts.publish ??
    ((args: string[], cwd: string) => void execFileSync('npm', args, { cwd, stdio: 'inherit' }))

  const dir = mkdtempSync(join(tmpdir(), 'formercial-reserve-'))
  try {
    writeFileSync(
      join(dir, 'package.json'),
      `${JSON.stringify(placeholder(name!, repo.license), null, 2)}\n`,
    )
    writeFileSync(
      join(dir, 'README.md'),
      `# ${name}\n\nPlaceholder. The first release is published from [formercial](https://github.com/${REPO}).\n`,
    )
    writeFileSync(join(dir, 'LICENSE'), readFileSync(join(opts.root, 'LICENSE')))
    publish(publishArgs(name!, opts.dryRun), dir)
    opts.log(
      opts.dryRun
        ? `Nothing published. ${name}@0.0.0 is what the real run would send.`
        : `Reserved ${name}@0.0.0. Next: add its trusted publisher on npmjs.com (workflow publish.yml, environment npm).`,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
