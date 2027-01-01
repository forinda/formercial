import { describe, expect, test } from 'vitest'
import { checkKey as theirs } from '@forinda/kickjs-storage'
import { checkKey } from './keys'

const OK = ['demo/project.json', 'a/b/c.png', 'demo/media/a b.png', 'x', 'демо/project.json']
const BAD = [
  '',
  '/demo/project.json',
  'demo//project.json',
  'demo/project.json/',
  'demo/../../etc/passwd',
  '../etc/passwd',
  'demo/./project.json',
  'demo\\project.json',
  'demo/\0.png',
]

describe('what a storage key may be', () => {
  test('a key is a key', () => {
    for (const key of OK) expect(checkKey(key), key).toBe(key)
  })

  test('and anything that could climb out of the root is not', () => {
    for (const key of BAD) expect(() => checkKey(key), key).toThrow()
  })

  // The rule is the driver's, kept here so core/storage can be read and written
  // with node:fs alone. If the two ever disagree this is the one to fix.
  test('the same rule the storage driver applies', () => {
    for (const key of [...OK, ...BAD]) {
      const mine = ((): string | null => {
        try {
          return checkKey(key)
        } catch {
          return null
        }
      })()
      const theirsIs = ((): string | null => {
        try {
          return theirs(key)
        } catch {
          return null
        }
      })()
      expect(mine, key).toBe(theirsIs)
    }
  })
})
