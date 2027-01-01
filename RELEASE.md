# Releasing

For maintainers. Kept at the root rather than in `site/`: the docs are moving
off VitePress onto ClarusJS content, and this is not page material.

A release is a git tag. `.github/workflows/publish.yml` does the rest: it
builds the headless package, installs the tarball somewhere that is not this
repository, renders a real video with it, and only then publishes.

```bash
pnpm release:dry 1.0.0   # the plan and the notes, nothing written
pnpm release 1.0.0       # changelog, version, tag, GitHub release
pnpm release --bump minor
```

`pnpm release` is safe to run again: every step checks whether it is already
done, so if a push is rejected or the network drops, fix it and run the same
command.

## What is published

Not this repository — `scripts/pack-headless.mjs` builds `dist/package`: the
renderer, three and zod, and the `formercial` bin. `pnpm pack:check` is the
gate that keeps project content, env files and agent settings out of it, and
it runs in CI before anything is packed.

## Two jobs, and why

`verify` does all the work and holds no token and no `id-token` permission,
because it is the job that runs third-party code — pnpm, playwright, every
dependency's install script. `publish` takes the tarball it produced and runs
`npm publish`, so the token is only ever in a job that does that one thing.

That split is not enough on its own, which is why the tools `verify` fetches
are pinned to exact versions. `verify` builds the artifact `publish` uploads,
so code that runs there reaches npm whether or not it can read a secret, and
`pnpm dlx playwright` with no version picks that code by the date of the run.

## Trusted publishing, once

npm only offers a trusted-publisher rule on a package that already exists, and
the workflow publishes with provenance from a tag — which leaves the first
publish with nowhere to come from. Reserve the name by hand, once, logged in
to npm.

`formercial` is already reserved: `0.0.0` is the placeholder, and the
`0.0.0-stage` beside it is npm's own staged-publishing artefact, not ours. What
follows is for a package this repository has yet to publish under, and the
command refuses to run against a name that exists.

```bash
pnpm exec kick formercial reserve-npm --dry-run   # what would be published
pnpm exec kick formercial reserve-npm             # a 0.0.0 placeholder
```

It refuses to publish over a package that already exists, and asks npm itself
rather than fetching the registry anonymously — a private scoped package
answers 404 with no token, and a placeholder that slipped into one would become
its `latest`. If npm cannot answer at all, it refuses rather than publishing.
The name and the licence come from `package.json`, not from the command.

Then, on npmjs.com: the package → **Settings** → **Trusted publisher** →
GitHub Actions, repository `forinda/formercial`, workflow `publish.yml`,
environment `npm`.

Only then can `NPM_TOKEN` go away, and only because the publish job installs an
npm that can use a trusted publisher. Node 22 bundles npm 10, which cannot:
npm learned OIDC in 11.5.1, and the job pins 12.2.3. Removing the secret while
the job still runs the bundled npm leaves a release with no way to publish at
all — the pin has to be in place first.
