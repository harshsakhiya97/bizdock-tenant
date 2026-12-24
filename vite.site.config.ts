import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The public creator site (site/), built on its own: npm run deploy:site → pride.viralsakhiya.com/ono-in and discovery.onocreators.com
export default defineConfig({
  root: path.resolve(import.meta.dirname, 'site'),
  envDir: import.meta.dirname,
  // the same folder is also discovery.onocreators.com (its root): site/public/.htaccess finds /ono-in/assets there
  base: '/ono-in/',
  plugins: [react()],
  build: { outDir: path.resolve(import.meta.dirname, 'dist-site'), emptyOutDir: true },
})
