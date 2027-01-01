/**
 * The app as the end-to-end tests run it: no Cloudflare runtime and no Neon,
 * so every repository is the in-memory one and nothing leaves the machine.
 * The production build uses `vite.config.ts` and never reads this file.
 */
import { fileURLToPath } from 'node:url'

import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))

export default defineConfig({
  root,
  // Its own cache, so a running `bun run dev` is left alone.
  cacheDir: `${root}node_modules/.vite-e2e`,
  resolve: {
    tsconfigPaths: true,
    alias: {
      'cloudflare:workers': fileURLToPath(
        new URL('./cloudflare-workers-stub.ts', import.meta.url),
      ),
    },
  },
  server: {
    watch: { ignored: ['**/e2e/**', '**/test-results/**', '**/.claude/**'] },
  },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
})
