import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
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