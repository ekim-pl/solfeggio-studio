import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  root: 'landing',
  base: '/solfeggio-studio/',
  publicDir: '../public',
  plugins: [tailwindcss()],
  build: {
    outDir: '../dist/pages',
    emptyOutDir: true,
    license: { fileName: 'third-party-licenses.md' },
  },
})
