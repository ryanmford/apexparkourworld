import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function disableHmrClientWsPlugin(): Plugin {
  return {
    name: 'disable-hmr-client-ws',
    apply: 'serve',
    transform(code, id) {
      if (id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
        return {
          code: code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '// HMR WebSocket disabled via DISABLE_HMR=true',
          ),
          map: null,
        };
      }
      return null;
    },
  };
}

export default defineConfig(() => {
  const disableHmr = process.env.DISABLE_HMR === 'true';
  const rawBase = (process.env.VITE_BASE_PATH || '/').trim();
  const basePath = `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/+$/, '/');

  return {
    base: basePath,
    plugins: [
      ...(disableHmr ? [disableHmrClientWsPlugin()] : []),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // Icons are matched by globPatterns below; keep includeAssets empty to avoid duplicate precache entries
        includeAssets: [],
        manifest: {
          id: basePath,
          name: 'APEX PARKOUR WORLD',
          short_name: 'APW',
          description:
            'Track belt progressions across Speed, Skill, and Style, Foundations video proofs, and Coaching Certifications on the public record.',
          theme_color: '#030303',
          background_color: '#030303',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: `${basePath}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/og/**',
            '**/assets/aistudio/**',
            '**/404.html',
            '**/home/**',
            '**/players/**',
            '**/coaches/**',
            '**/hof/**',
          ],
          navigateFallback: `${basePath}index.html`,
          navigateFallbackDenylist: [/^\/api\//, /^\/og\//, /\.[a-z0-9]+$/i],
          runtimeCaching: [
            {
              urlPattern: /\/(api\/snapshot|snapshot(-directory)?\.json)(\?.*)?$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'apw-snapshot-cache',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/api\/athletes\/[a-z0-9-]+$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'apw-athlete-detail-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: !disableHmr,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'ui-vendor': ['lucide-react', '@tanstack/react-virtual'],
            'state-vendor': ['zustand', 'localforage', 'papaparse'],
          },
        },
      },
    },
    server: {
      port: 3000,
      host: true,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: !disableHmr,
      ...(disableHmr ? { ws: false as const } : {}),
      watch: disableHmr ? null : {},
    },
  };
});
