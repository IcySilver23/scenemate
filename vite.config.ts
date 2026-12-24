import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const ALLOWED_TMDB = [
  /^configuration$/,
  /^genre\/movie\/list$/,
  /^genre\/tv\/list$/,
  /^movie\/popular$/,
  /^movie\/top_rated$/,
  /^movie\/upcoming$/,
  /^movie\/now_playing$/,
  /^trending\/movie\/week$/,
  /^discover\/movie$/,
  /^search\/movie$/,
  /^find\/[^/]+$/,
  /^collection\/\d+$/,
  /^person\/\d+$/,
  /^person\/\d+\/(movie_credits|combined_credits|external_ids)$/,
  /^movie\/\d+$/,
  /^movie\/\d+\/(similar|recommendations|external_ids)$/,
  /^movie\/\d+\/watch\/providers$/,
  /^watch\/providers\/movie$/,
  /^tv\/popular$/,
  /^tv\/top_rated$/,
  /^tv\/on_the_air$/,
  /^trending\/tv\/week$/,
  /^discover\/tv$/,
  /^search\/tv$/,
  /^tv\/\d+$/,
  /^tv\/\d+\/watch\/providers$/,
  /^watch\/providers\/tv$/,
];

function normalizeBase(raw: string | undefined): string {
  const value = (raw || '/').trim();
  if (!value || value === '/') return '/';
  return `/${value.replace(/^\/+|\/+$/g, '')}/`;
}

/** Dev-only proxy so the TMDB token never reaches the browser bundle. */
function tmdbProxy(token: string | undefined): Plugin {
  return {
    name: 'scenemate-tmdb-proxy',
    configureServer(server) {
      server.middlewares.use('/api/tmdb', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (!token) {
          send(501, { error: 'TMDB is not configured', demo: true });
          return;
        }
        try {
          const incoming = new URL(req.url || '/', 'http://localhost');
          const path = incoming.pathname.replace(/^\/+/, '');
          if (!ALLOWED_TMDB.some((rule) => rule.test(path))) {
            send(400, { error: 'Unsupported TMDB path' });
            return;
          }
          const target = new URL(`${TMDB_BASE}/${path}`);
          incoming.searchParams.forEach((value, key) => {
            if (key !== 'api_key') target.searchParams.set(key, value);
          });
          const upstream = await fetch(target, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          });
          const text = await upstream.text();
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(text);
        } catch (error) {
          send(502, { error: error instanceof Error ? error.message : 'TMDB request failed' });
        }
      });
    },
  };
}

/**
 * GitHub Pages has no URL rewrites. Emit a 404 page that redirects deep links
 * to the app shell, where index.html restores the route before React Router starts.
 */
function githubPagesFallback(base: string): Plugin {
  return {
    name: 'scenemate-github-pages-fallback',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: '404.html',
        source: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex" />
    <title>SceneMate</title>
    <script>
      (function () {
        var base = ${JSON.stringify(base)};
        var l = window.location;
        var path = l.pathname;
        if (path.indexOf(base) === 0) path = path.slice(base.length);
        var route = '/' + path + l.search + l.hash;
        l.replace(l.origin + base + '?r=' + encodeURIComponent(route));
      })();
    </script>
  </head>
  <body></body>
</html>
`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = normalizeBase(env.VITE_BASE_PATH || process.env.VITE_BASE_PATH);
  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      tmdbProxy(env.TMDB_READ_ACCESS_TOKEN),
      githubPagesFallback(base),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          name: 'SceneMate — Movie and show nights, decided together',
          short_name: 'SceneMate',
          description: 'An adaptive movie and show matcher for couples. Swipe separately, decide together.',
          theme_color: '#08080b',
          background_color: '#08080b',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: base,
          scope: base,
          id: base,
          categories: ['entertainment', 'lifestyle'],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          screenshots: [
            { src: 'screenshots/home-mobile.png', sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: 'Home screen with a movie or show pick for both of you' },
            { src: 'screenshots/swipe-mobile.png', sizes: '390x844', type: 'image/png', form_factor: 'narrow', label: 'Swipe deck for a movie or show night' },
            { src: 'screenshots/home-wide.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: 'SceneMate home on a large screen' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
          globIgnores: ['push-sw.js', 'tvmaze/**'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          importScripts: ['push-sw.js'],
          // Precache the app shell, page chunks and seed catalog so a reload works offline.
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/assets\/.*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-js-v1',
                expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/image\.tmdb\.org\/t\/p\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tmdb-images-v1',
                expiration: { maxEntries: 320, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
    ],
    server: { host: '127.0.0.1', port: 5173 },
    preview: { host: '127.0.0.1', port: 4173 },
  };
});
