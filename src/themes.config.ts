// Looks your plugin brings with it: eight colors and three font families,
// named so a project can be started in one or switched to it in the editor.
//
// Applying a theme copies its values into the project, so nothing about a
// render has to know your theme exists and a project stays a complete
// description of itself.
//
//   registerTheme({
//     api: PLUGIN_API,
//     id: 'myorg/dusk',
//     title: 'Dusk',
//     description: 'Warm grey, for talks recorded in the evening',
//     theme: {
//       colors: { bg: '#1b1a21', panel: '#24222c', line: '#3a3646', fg: '#f2eef7',
//                 muted: '#a49db3', accent: '#ffb86b', good: '#8fd6a8', bad: '#ef7b72' },
//       fonts: { display: 'Unbounded', body: 'IBM Plex Sans', mono: 'JetBrains Mono' },
//     },
//   })
//
// Ids need a scope: `myorg/dusk`, not `dusk`. A theme that brings a font
// registers the face in fonts.config.ts — an @font-face cannot live in a
// shadow root, so they all go through the player's hoist to the page.
import { PLUGIN_API } from '@/core/plugin-id'
import { registerTheme } from '@/core/project/themes'

export default []

export { registerTheme, PLUGIN_API }
