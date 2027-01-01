import markdown from '@clarusjs/content'
import { themeDocs } from '@clarusjs/theme-docs/vite.js'
import { organization, website } from 'clarusjs/seo'
import clarusjs from 'clarusjs/vite'
import { defineConfig } from 'vite'

const SITE = 'https://forinda.github.io/formercial'

// Published to GitHub Pages at https://forinda.github.io/formercial/
//
// The root is this folder, so the build writes site/dist and leaves the app's
// own dist/ alone — dist/package is what npm publishes.
export default defineConfig({
  root: import.meta.dirname,
  base: '/formercial/',
  plugins: [
    // Reads src/pages for the sidebar's data and builds the search index.
    themeDocs(),
    clarusjs({
      sources: [markdown({ layout: '/src/layouts/docs.tscl' })],
      // Canonical URLs, Open Graph and Twitter cards, sitemap.xml and
      // robots.txt all come from knowing the site's address. The VitePress
      // config had the address for its sitemap; this is where it lives now.
      site: {
        url: SITE,
        name: 'Formercial',
        image: '/formercial-intro.jpg',
      },
      head: {
        titleTemplate: '%s · Formercial',
        tags: [
          ['link', { rel: 'icon', href: '/favicon.svg' }],
          // Search Console. Carried over from the VitePress config.
          [
            'meta',
            {
              name: 'google-site-verification',
              content: '7K2ToZEha4-8GYymarMDrEi5pbiAa8Bl8vsAWp4sr2M',
            },
          ],
        ],
        jsonLd: [
          website({ name: 'Formercial', url: SITE }),
          organization({
            name: 'Formercial',
            url: SITE,
            logo: `${SITE}/logo.svg`,
            sameAs: ['https://github.com/forinda/formercial'],
          }),
          // clarusjs/seo has no helper for this one, and it is the thing the
          // site is actually about.
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: 'Formercial',
            applicationCategory: 'MultimediaApplication',
            operatingSystem: 'Linux, macOS, Windows',
            url: SITE,
            license: 'https://www.apache.org/licenses/LICENSE-2.0',
            description:
              'Make short product commercials and teaching videos from programmable scenes, on your own machine.',
          },
        ],
      },
    }),
  ],
})
