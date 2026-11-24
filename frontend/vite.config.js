import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Emits sw.js with the list of built static files to precache.
function appShellWorker() {
  return {
    name: 'app-shell-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).map((name) => `/${name}`)
      const shell = ['/', '/manifest.webmanifest', '/favicon.svg', ...files.filter((name) => name !== '/index.html'), '/index.html']
      const version = createHash('sha256').update(shell.join('\n')).digest('hex').slice(0, 12)
      const source = readFileSync(new URL('./sw/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('/*SHELL*/[]', JSON.stringify(shell))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), appShellWorker()],
})
