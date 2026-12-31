// Your own starting points, on top of the ones that ship here. Most of what makes
// a block approachable is having something to open and change, so a plugin that
// ships blocks usually wants a preset using them.
//
// Ids need a scope: `myorg/tour`, not `tour`.
//
// Register blocks before presets: a preset's project is read through the schema,
// so a block it uses has to be known by then.
//
//   registerPreset({
//     id: 'myorg/tour',
//     title: 'A tour of our blocks',
//     description: 'Every block we ship, with notes',
//     lang: 'none',
//     project: parseProject({ … }),
//   })
import { registerPreset } from '@/presets'

export { registerPreset }
