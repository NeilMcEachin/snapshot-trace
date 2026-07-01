import { defineConfig } from 'tsup'
import { copyFileSync, mkdirSync } from 'node:fs'

export default defineConfig({
  entry: { recorder: 'src/recorder.ts', vite: 'src/vite.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  outDir: 'dist',
  onSuccess: async () => {
    mkdirSync('dist', { recursive: true })
    copyFileSync('src/server.mjs', 'dist/server.mjs')
    copyFileSync('src/cli.mjs', 'dist/cli.mjs')
  },
})
