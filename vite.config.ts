import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  // GitHub Pages project site is served under /rovixane-forge/.
  // Set GITHUB_PAGES=true (done in .github/workflows/deploy-pages.yml)
  // for the Pages build; local dev keeps base '/'.
  base: process.env.GITHUB_PAGES === 'true' ? '/rovixane-forge/' : '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    include: ['monaco-editor'],
  },
  test: {
    // Deno tests live under supabase/ and import jsr: specifiers that
    // Vitest cannot resolve (they run under `deno test` instead). Keep
    // them out of the Node suite or `pnpm test` — and the Pages deploy,
    // which runs it — fails on the unresolvable import.
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/supabase/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*',
    ],
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
