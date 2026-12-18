import { defineConfig } from 'vite'
import mdx from '@mdx-js/rollup'
import gfm from 'remark-gfm'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Pack the public engine at startup so the checksum covers exactly what an
// npm user receives, including declarations and metadata, excluding the lab.
function coreChecksum() {
  const cwd = fileURLToPath(new URL('../../packages/core/', import.meta.url))
  const result = execFileSync('pnpm', ['pack', '--json', '--pack-destination', '../../dist'], {
    cwd,
    encoding: 'utf8',
  })
  const { filename } = JSON.parse(result)
  return createHash('sha1').update(readFileSync(filename)).digest('hex')
}
export default defineConfig({
  base: process.env.PAGES_BASE_PATH || '/',
  define: { 'import.meta.env.CORE_SHASUM': JSON.stringify(coreChecksum()) },
  plugins: [
    mdx({ include: /packages\/(core|web|cli)\/README\.md$/, format: 'md', remarkPlugins: [gfm] }),
    react(),
    tailwindcss(),
  ],
  // Markdown lives outside the lab, in packages which do not depend on React.
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@': new URL('./src', import.meta.url).pathname },
  },
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          controls: ['radix-ui'],
        },
      },
    },
  },
})
