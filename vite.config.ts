import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// HTTPS é obrigatório para a câmara no telemóvel quando se acede pelo IP da rede local.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    basicSsl(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Bombado: treino em casa',
        short_name: 'Bombado',
        description: 'Treino em casa com contagem de repetições pela câmara.',
        lang: 'pt-PT',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b0d10',
        theme_color: '#0b0d10',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['mediapipe/**', 'models/**'],
        runtimeCaching: [
          {
            // WASM e modelos são grandes: guardados na primeira utilização e servidos da cache depois.
            urlPattern: ({ url }) => /\/(mediapipe|models)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'pose-assets',
              expiration: { maxEntries: 8 },
              rangeRequests: true,
            },
          },
        ],
      },
    }),
  ],
  build: { target: 'es2023' },
});
