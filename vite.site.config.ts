import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The public creator site (site/), built on its own: npm run deploy:site → /ono-in/
export default defineConfig({
  root: path.resolve(import.meta.dirname, 'site'),
  envDir: import.meta.dirname,
  base: '/ono-in/',
  plugins: [react()],
  build: { outDir: path.resolve(import.meta.dirname, 'dist-site'), emptyOutDir: true },
})
