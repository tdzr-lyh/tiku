import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function pdfResources() {
  const source = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url))
  return {
    name: 'tiku-pages-pdf-resources',
    async writeBundle({ dir }) {
      await Promise.all(['cmaps', 'standard_fonts', 'iccs', 'wasm', 'LICENSE'].map(resource =>
        cp(resolve(source, resource), resolve(dir, 'assets/pdf', resource), { recursive: true })))
    }
  }
}

function browserStorage(enabled) {
  const module = '\0tiku-browser-storage-disabled'
  return {
    name: 'tiku-browser-storage',
    resolveId(source) {
      if (source === 'tiku-browser-storage') {
        return enabled ? fileURLToPath(new URL('./src/lib/browser-library.js', import.meta.url)) : module
      }
    },
    load(source) {
      if (source === module) return 'export function createBrowserLibrary() { throw new Error("Pages mode required") }'
    }
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), browserStorage(mode === 'pages'), mode === 'pages' && pdfResources()],
  base: './',
  build: { outDir: mode === 'pages' ? 'dist-pages' : 'dist' },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true
      }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 4173
  }
}))
