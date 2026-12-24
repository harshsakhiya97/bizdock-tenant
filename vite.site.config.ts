import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The public creator site (site/), built on its own: npm run deploy:site → /ono-in/, npm run deploy:discovery → discovery.onocreators.com
export default defineConfig({
  root: path.resolve(import.meta.dirname, 'site'),
  envDir: import.meta.dirname,
  // /ono-in/ on pride.viralsakhiya.com, / on discovery.onocreators.com (deploy.*.config BASE_PATH)
  base: process.env.VITE_BASE_PATH || '/ono-in/',
  plugins: [react()],
  build: { outDir: path.resolve(import.meta.dirname, 'dist-site'), emptyOutDir: true },
})
