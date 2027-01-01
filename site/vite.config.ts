import markdown from '@clarusjs/content'
import { themeDocs } from '@clarusjs/theme-docs/vite.js'
import clarusjs from 'clarusjs/vite'
import { defineConfig } from 'vite'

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
    clarusjs({ sources: [markdown({ layout: '/src/layouts/docs.tscl' })] }),
  ],
})
