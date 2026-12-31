// What a plugin may call the things it adds.
//
// The built-in blocks, transitions and actor kinds are bare words — `code`,
// `fade`, `box` — and projects are full of them, so they stay. Anything
// registered on top has to be namespaced, which is what keeps a plugin from
// quietly taking a name a later release of formercial wants, or from taking one
// another plugin already has.
//
// The shape follows this project's DI tokens: <scope>/<name>.

/** Reserved for what ships with formercial, the way `kick/` is for kickjs. */
const RESERVED = ['formercial', 'kick']

const SHAPE = /^[a-z][a-z0-9-]*\/[a-z0-9][a-z0-9/-]*$/

/**
 * Checks the name a plugin is registering, and says what is wrong with it rather
 * than only that something is. Throws, because registration happens at boot: a
 * bad name should stop the app starting, not surface at frame 300.
 */
export function checkPluginId(kind: string, id: string): void {
  if (!id.includes('/'))
    throw new Error(
      `a registered ${kind} needs a scope, as in "myorg/${id || 'thing'}": "${id}" could collide with a built-in one`,
    )
  if (!SHAPE.test(id))
    throw new Error(
      `"${id}" is not a usable ${kind} name: lower-case letters, digits and - only, as in "myorg/thing"`,
    )
  const [scope] = id.split('/')
  if (RESERVED.includes(scope))
    throw new Error(`"${scope}/" is reserved for what ships with formercial; pick your own scope`)
}
