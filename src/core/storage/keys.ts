// What a storage key may be, for a workspace that brings its own disk.
//
// The same rule `@forinda/kickjs-storage`'s checkKey applies, kept here so that
// `core/storage` can be read and written with node:fs alone — the headless
// renderer ships without the framework that package peers on. keys.test.ts
// checks the two agree, so this cannot drift into being the weaker of the pair.

/**
 * `key`, if it is one: `<slug>/<path>`, with no segment that is empty, `.` or
 * `..`, no backslash and no NUL. Throws otherwise.
 *
 * It is a path guard, not a tidy-up: nothing is normalised away, so a key that
 * would climb out of the root is refused rather than quietly rewritten.
 */
export function checkKey(key: string): string {
  if (
    typeof key !== 'string' ||
    key === '' ||
    key.includes('\\') ||
    key.includes('\0') ||
    key.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')
  )
    throw new Error(`storage: invalid key '${String(key)}'`)
  return key
}
