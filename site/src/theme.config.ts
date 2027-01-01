import pages from 'virtual:theme-docs/pages'
import type { ThemeConfig } from '@clarusjs/theme-docs/nav.ts'

/**
 * The docs theme's settings. The sidebar is written out here rather than
 * generated from src/pages, so the order is the reading order rather than the
 * alphabet: "Getting started" comes before "Making a commercial".
 */
export const config: ThemeConfig = {
  brand: { text: 'Formercial', logo: '/logo.svg' },
  siteUrl: 'https://forinda.github.io/formercial',
  search: true,
  editLink: 'https://github.com/forinda/formercial/edit/main/site/src/pages/:file',
  // Both "Edit this page" and "Last updated" are looked up in `pages`, so
  // without it the theme shows neither. themeDocs() serves it.
  pages,
  footer: 'Apache 2.0. Copyright 2026 Felix Orinda and the Formercial contributors.',
  social: [{ label: 'GitHub', href: 'https://github.com/forinda/formercial', icon: 'github' }],
  sections: [
    {
      key: 'guide',
      title: 'Guide',
      href: '/guide/getting-started',
      groups: [
        {
          title: 'Guide',
          icon: 'book',
          items: [
            { title: 'Getting started', href: '/guide/getting-started' },
            { title: 'Making a commercial', href: '/guide/making-a-commercial' },
            { title: 'Voice', href: '/guide/voice' },
            { title: 'Doodle videos', href: '/guide/doodles' },
            { title: '3D scenes', href: '/guide/3d-scenes' },
            { title: 'Teaching videos', href: '/guide/teaching-videos' },
            { title: 'Custom scenes', href: '/guide/custom-scenes' },
            { title: 'Rendering', href: '/guide/rendering' },
            { title: 'History', href: '/guide/history' },
            { title: 'Command line', href: '/guide/command-line' },
            { title: 'Agents (MCP)', href: '/guide/agents' },
            { title: 'Troubleshooting', href: '/guide/troubleshooting' },
          ],
        },
      ],
    },
    {
      key: 'reference',
      title: 'Reference',
      href: '/reference/configuration',
      groups: [
        {
          title: 'Reference',
          icon: 'code',
          items: [
            { title: 'Configuration', href: '/reference/configuration' },
            { title: 'project.json', href: '/reference/project-json' },
            { title: 'Blocks', href: '/reference/blocks' },
            { title: 'Drivers, voices and aligners', href: '/reference/drivers' },
          ],
        },
      ],
    },
    {
      key: 'contributing',
      title: 'Contributing',
      href: '/contributing/',
      groups: [
        {
          title: 'Contributing',
          icon: 'wrench',
          items: [
            { title: 'How to contribute', href: '/contributing/' },
            { title: 'Architecture', href: '/contributing/architecture' },
            { title: 'Security', href: '/contributing/security' },
          ],
        },
      ],
    },
  ],
}
