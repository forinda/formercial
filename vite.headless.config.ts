import { defineConfig } from 'vite'

// The published renderer: the bin, the commands, core and player.
//
//   vite build --config vite.headless.config.ts  → dist/headless/
//
// Bundled rather than compiled file by file so that what ships is one tree with
// no path aliases to resolve at runtime, and so that anything that reached for
// the app would show up here as a dependency rather than at someone's install.
// zod and three stay external: they are the package's two dependencies.
process.env.NODE_ENV = 'production'

export default defineConfig({
  envDir: false,
  resolve: { tsconfigPaths: true },
  ssr: { target: 'node', noExternal: true },
  build: {
    target: 'node22',
    ssr: true,
    outDir: 'dist/headless',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    rolldownOptions: {
      input: { bin: 'src/cli/bin.ts' },
      external: ['zod', 'three', /^three\//, /^node:/],
      output: { format: 'esm', entryFileNames: '[name].js', banner: '#!/usr/bin/env node' },
    },
  },
})
