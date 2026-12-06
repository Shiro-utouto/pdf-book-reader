import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execFileSync } from 'node:child_process';

// GitHub Pages では /<リポジトリ名>/ の下で配信するので、BASE_PATH で切り替える
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [
    {
      // pdf.js と tesseract.js の配信ファイルを public/ にコピー
      name: 'copy-assets',
      buildStart() {
        execFileSync(process.execPath, ['scripts/copy-assets.mjs'], { stdio: 'inherit' });
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*'],
      manifest: {
        name: 'PDFブックリーダー',
        short_name: 'ブックリーダー',
        description: 'PDFを本のようにめくって読み、マーカー・付箋・しおりで勉強できるビューア',
        lang: 'ja',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#2f4a3d',
        theme_color: '#2f4a3d',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // インストールしたアプリで PDF を開けるようにする（Windows の Chrome / Edge）
        file_handlers: [{ action: '.', accept: { 'application/pdf': ['.pdf'] } }],
        launch_handler: { client_mode: 'focus-existing' },
      } as Record<string, unknown>,
      workbox: {
        // アプリ本体・pdf.js の CMap/フォント/wasm・文字認識の worker/コア/辞書をすべて先に保存して、初回からオフラインで動かす
        globPatterns: ['**/*.{html,js,mjs,css,svg,png,wasm,bcmap,pfb,ttf,icc,gz}', 'dict/**/*.txt'],
        // SIMD のない古い端末用のコアは、使うときだけ取りに行く（Chrome/Edge と iPad の Safari は SIMD 版を使う）
        // 高精度の文字認識（NDLOCR-Lite）の ONNX Runtime（約15MB）も、使うときに保存する
        globIgnores: ['**/tess/core/tesseract-core-lstm.wasm.js', '**/ort-wasm-*.wasm'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/assets/ort-wasm-') && url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'ndl-runtime', expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/tess/'),
            handler: 'CacheFirst',
            options: { cacheName: 'tess-extra' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  server: { port: 5173 },
  preview: { port: 4173 },
});
