import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  build: {
    // Deux pages de démarrage : le site (index.html) et l'espace commerçant
    // (commercant.html), qui embarquent la même application.
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        commercant: resolve(__dirname, 'commercant.html'),
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      includeAssets: ['favicon.svg', 'logo.png'],
      // Le manifeste est maintenant un fichier statique (public/manifest.webmanifest) :
      // le plugin ne doit plus injecter son propre lien <link rel="manifest">, qui
      // doublonnait celui d'index.html et empêchait l'espace commerçant d'avoir
      // son propre manifeste (« RAMCI Boutique »).
      manifest: false,
      injectManifest: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
      }
    })
  ]
})