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
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
