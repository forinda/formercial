// @vitest-environment node
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { run } from './bin'

const lines: string[] = []
const log = (line: string) => void lines.push(line)
const said = () => lines.join('\n')

let cwd: string
beforeEach(() => {
  lines.length = 0
  cwd = process.cwd()
})
afterEach(() => process.chdir(cwd))

describe('the published front door', () => {
  test('says what it can do, and asking is not an error', async () => {
    expect(await run(['--help'], log)).toBe(0)
    expect(said()).toContain('formercial render <project>')
    // Nothing: a usage message and a non-zero code, as a CLI does.
    lines.length = 0
    expect(await run([], log)).toBe(1)
    expect(said()).toContain('formercial new <name>')
  })

  test('sends the commands that need the editor back to the repository', async () => {
    // These exist in the repo as `kick formercial …`; failing with "No command"
    // would send someone looking for a typo instead.
    for (const name of ['history', 'rollback', 'preview', 'mcp']) {
      lines.length = 0
      expect(await run([name, 'demo'], log), name).toBe(1)
      expect(said(), name).toContain('needs the editor')
      expect(said(), name).toContain(`kick formercial ${name}`)
    }
  })

  test('an unknown command is a usage message, not a stack trace', async () => {
    expect(await run(['explode'], log)).toBe(1)
    expect(said()).toContain('No command "explode"')
    expect(said()).toContain('formercial render <project>')
  })

  test('a command that needs a project says so', async () => {
    await expect(run(['render'], log)).rejects.toThrow('render needs a project')
  })

  test('makes a project in the folder it is run in, with no kick.config.ts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'formercial-bin-'))
    process.chdir(dir)
    expect(await run(['new', 'Bin Made This'], log)).toBe(0)
    expect(existsSync(join(dir, 'projects', 'bin-made-this', 'project.json'))).toBe(true)
    // And reads it back by path, which is what `npx formercial render ./x` does.
    lines.length = 0
    expect(await run(['check', './projects/bin-made-this'], log)).toBe(0)
    expect(said()).toContain('all doodle text reads fine')
  })
})
