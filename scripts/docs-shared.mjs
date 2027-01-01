// The Contributing and Security pages are the repository's own CONTRIBUTING.md
// and SECURITY.md, not a second copy of them. GitHub wants those two at the
// root, and the docs site's project is site/, so an @include cannot reach them:
// @clarusjs/content refuses a file outside the project, which is the right
// default. They are copied in here instead, before the site builds.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const into = join(root, 'site/src/shared')
mkdirSync(into, { recursive: true })
for (const file of ['CONTRIBUTING.md', 'SECURITY.md']) {
  copyFileSync(join(root, file), join(into, file))
}
