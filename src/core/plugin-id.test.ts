import { describe, expect, test } from 'vitest'
import { checkPluginId } from './plugin-id'

describe('what a plugin may call what it adds', () => {
  test('a scoped lower-case name is fine', () => {
    for (const id of ['myorg/chart', 'my-org/luma-wipe', 'acme/charts/bar', 'a1/b2'])
      expect(() => checkPluginId('block', id), id).not.toThrow()
  })

  test('a bare name is refused, because that is where the built-ins live', () => {
    // The built-ins are bare and projects are full of them. A plugin taking one
    // would shadow it, or be shadowed by a later release that adds it.
    expect(() => checkPluginId('block', 'chart')).toThrow('needs a scope')
    // The message suggests a usable name rather than only objecting.
    expect(() => checkPluginId('block', 'chart')).toThrow('myorg/chart')
  })

  test('the first-party scopes are reserved', () => {
    for (const id of ['formercial/chart', 'kick/chart'])
      expect(() => checkPluginId('block', id), id).toThrow('reserved')
  })

  test('a name that is awkward in a file or a selector is refused', () => {
    for (const id of [
      'MyOrg/Chart',
      'my org/chart',
      'my.org/chart',
      'myorg/',
      '/chart',
      'myorg//x',
    ])
      expect(() => checkPluginId('block', id), id).toThrow()
  })

  test('it says which kind of thing it is talking about', () => {
    expect(() => checkPluginId('transition', 'swipe')).toThrow('a registered transition')
    expect(() => checkPluginId('actor kind', 'pipe')).toThrow('a registered actor kind')
  })
})
