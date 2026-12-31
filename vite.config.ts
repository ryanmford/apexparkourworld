/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const NO_WS_VITE_CLIENT_SHIM = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
`;

function disableHmrClientWsPlugin(): Plugin {
  return {
    name: 'disable-hmr-client-ws',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = (req.url || '').split('?')[0];
        if (reqPath === '/@vite/client' || reqPath.endsWith('/@vite/client')) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(NO_WS_VITE_CLIENT_SHIM);
          return;
        }
        next();
      });
    },
    transformIndexHtml(html) {
      return html.replace(/<script\s+type="module"\s+src="[^"]*\/@vite\/client"><\/script>/g, '');
    },
  };
}

function stripPlatformArtifactsPlugin(): Plugin {
  const cleanScratch = () => {
    for (const rel of [
      'public/assets/aistudio',
      'dist/assets/aistudio',
      'bun.lock',
      'bun.lockb',
    ]) {
      try {
        fs.rmSync(path.resolve(__dirname, rel), { recursive: true, force: true });
      } catch {
        // Non-fatal cleanup
      }
    }
    try {
      fs.rmdirSync(path.resolve(__dirname, 'public/assets'));
    } catch {
      // Non-empty or absent directory — leave intact
    }
  };
  return {
    name: 'strip-platform-artifacts',
    apply: 'build',
    buildStart() {
      cleanScratch();
    },
    closeBundle() {
      cleanScratch();
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const disableHmr = (env.DISABLE_HMR || process.env.DISABLE_HMR) === 'true';
  const rawBase = (env.VITE_BASE_PATH || process.env.VITE_BASE_PATH || '/').trim();
  const basePath = `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/+$/, '/');
  const rawMapboxToken = (
    env.VITE_MAPBOX_ACCESS_TOKEN ||
    env.VITE_MAPBOX_TOKEN ||
    env.MAPBOX_ACCESS_TOKEN ||
    process.env.VITE_MAPBOX_ACCESS_TOKEN ||
    process.env.VITE_MAPBOX_TOKEN ||
    process.env.MAPBOX_ACCESS_TOKEN ||
    ''
  ).trim();
  // Only expose public Mapbox tokens (pk.*) to the browser bundle — never secret sk.* keys
  const publicMapboxToken = rawMapboxToken.startsWith('pk.') ? rawMapboxToken : '';

  return {
    base: basePath,
    ...(publicMapboxToken
      ? {
          define: {
            'import.meta.env.VITE_MAPBOX_ACCESS_TOKEN': JSON.stringify(publicMapboxToken),
          },
        }
      : {}),
    plugins: [
      ...(disableHmr ? [disableHmrClientWsPlugin()] : []),
      stripPlatformArtifactsPlugin(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        // Icons are matched by globPatterns below; keep includeAssets empty to avoid duplicate precache entries
        includeAssets: [],
        manifest: {
          id: basePath,
          name: 'APEX PARKOUR WORLD',
          short_name: 'Apex Parkour World',
          description:
            'Track level-up progressions across Speed, Skill, and Free, Foundations video proofs, and Coaching Certifications on the public record.',
          theme_color: '#030303',
          background_color: '#030303',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          categories: ['sports', 'fitness'],
          shortcuts: [
            {
              name: 'Spot Map',
              short_name: 'Map',
              description: 'Explore verified Speed courses and Skill challenges worldwide',
              url: `${basePath}map`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Leaderboards',
              short_name: 'Rankings',
              description: 'Browse Players, Setters, and Coaches rankings',
              url: `${basePath}players`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Hall of Fame',
              short_name: 'HOF',
              description: 'All-time cross-discipline milestones and consistency streaks',
              url: `${basePath}hof`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
          ],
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
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/og/**',
            '**/assets/aistudio/**',
            '**/athletes/**',
            '**/sitemap.xml',
            '**/robots.txt',
            '**/404.html',
            '**/home/**',
            '**/map/**',
            '**/players/**',
            '**/setters/**',
            '**/coaches/**',
            '**/hof/**',
            '**/submit/**',
            '**/stats/**',
            '**/mapbox-vendor-*.js',
            '**/mapbox-vendor-*.css',
            '**/MapView-*.js',
            '**/MapView-*.css',
            '**/map-utils-*.js',
            '**/MapListView-*.js',
            '**/video-embeds-*.js',
            '**/NotFoundView-*.js',
            '**/apw-sheets-*.js',
            '**/apw-compute-*.js',
            '**/papaparse-*.js',
            '**/dataWorker-*.js',
            '**/PlayerPassport-*.js',
            '**/APWSubmitModal-*.js',
            '**/SpotPinPicker-*.js',
            '**/APWVideoModal-*.js',
            '**/APWGlobalSearch-*.js',
            '**/APWFoundationsModal-*.js',
            '**/APWOnboarding-*.js',
            '**/APWCompareDrawer-*.js',
            '**/StoryCardPreviewModal-*.js',
            '**/SpotInspectorDrawer-*.js',
            '**/SessionQueueDrawer-*.js',
            '**/HOFView-*.js',
            '**/*latin-ext*.woff2',
            '**/snapshot.json',
            '**/snapshot-directory.json',
          ],
          navigateFallback: `${basePath}index.html`,
          navigateFallbackDenylist: [
            /^\/api\//,
            /(?:^|\/)og\//,
            /\/snapshot(?:-directory)?\.json$/,
            /\/athletes\/.*\.json$/,
            /\.[a-z0-9]+$/i,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /\/assets\/.*\.(?:js|css)$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'apw-lazy-assets-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /\/fonts\/.*\.woff2$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'apw-fonts-cache',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.pathname === '/api/snapshot' ||
                url.pathname.endsWith('/snapshot.json') ||
                url.pathname.endsWith('/snapshot-directory.json'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'apw-snapshot-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                /^\/api\/athletes\/[^/]+$/i.test(url.pathname) ||
                /\/athletes\/[^/]+\.json$/i.test(url.pathname),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'apw-athlete-detail-cache',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                (url.hostname === 'api.mapbox.com' ||
                  url.hostname.endsWith('.tiles.mapbox.com')) &&
                !url.pathname.includes('/geocoding/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'apw-map-tiles-cache',
                expiration: {
                  maxEntries: 300,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react-router-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router-dom',
        'lucide-react',
        'zustand',
        '@tanstack/react-virtual',
        'papaparse',
        'mapbox-gl',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            const normalized = id.replace(/\\/g, '/');
            if (
              /\/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(
                normalized,
              )
            ) {
              return 'react-vendor';
            }
            if (/\/node_modules\/(lucide-react|@tanstack\/react-virtual)\//.test(normalized)) {
              return 'ui-vendor';
            }
            if (/\/node_modules\/zustand\//.test(normalized)) {
              return 'state-vendor';
            }
            if (/\/node_modules\/mapbox-gl\//.test(normalized)) {
              return 'mapbox-vendor';
            }
            return undefined;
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
    test: {
      isolate: false,
    },
  };
});
