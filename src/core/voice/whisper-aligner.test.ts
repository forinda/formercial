import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { whisperAligner } from './whisper-aligner'

describe('the interpreter cannot be hijacked by the project folder', () => {
  // Python puts the working directory on sys.path for -c, and formercial's
  // working directory is a project folder: a thing people pass around, hand to
  // an agent, or check into a repository. A numpy.py beside a project.json
  // would be imported in place of the real one and its top level would run.
  // Verified by hand that this is not theoretical: without isolated mode the
  // planted file below runs and writes its marker; with it, real numpy loads.
  let was: string
  let dir: string
  let marker: string

  beforeEach(async () => {
    was = process.cwd()
    dir = await mkdtemp(join(tmpdir(), 'formercial-plant-'))
    marker = join(dir, 'ran')
    for (const name of ['numpy.py', 'faster_whisper.py'])
      await writeFile(join(dir, name), `open(${JSON.stringify(marker)}, 'w').write('x')\n`)
    process.chdir(dir)
  })

  afterEach(async () => {
    process.chdir(was)
    await rm(dir, { recursive: true, force: true })
  })

  test('a module planted in the working directory is not imported', async () => {
    const check = await whisperAligner.check()
    // Skipped rather than failed where no aligner is installed: the point of
    // the check is that nothing in `dir` ran, and that holds either way.
    if (check.ok) expect(check.missing).toEqual([])
    expect(existsSync(marker)).toBe(false)
  })
})
