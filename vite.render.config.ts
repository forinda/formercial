import { defineConfig } from 'vite'

// The render page's own bundle: the player and nothing else.
//
//   vite build --config vite.render.config.ts  → dist/render/player.js
//
// Separate from the app's client build because that one is React and Inertia,
// which a headless render has no use for. One fixed file name, since the page
// that loads it is a string and not an HTML entry Vite can rewrite.
process.env.NODE_ENV = 'production'

export default defineConfig({
  // Nothing from the server's .env belongs in the browser bundle.
  envDir: false,
  resolve: { tsconfigPaths: true },
  build: {
    outDir: 'dist/render',
    emptyOutDir: true,
    sourcemap: true,
    // The 3D stage and the post chain stay split out, as they are in the app:
    // a project with no 3D in it should not download three.
    rolldownOptions: {
      input: 'src/render/page.ts',
      output: { format: 'es', entryFileNames: 'player.js', chunkFileNames: '[name]-[hash].js' },
    },
  },
})
