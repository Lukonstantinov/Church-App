import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * The background-removal engine (MediaPipe, lib/cutout.ts) runs as WebAssembly: its files
 * are copied next to the app so phones load them from our own site, not a third party.
 */
function mediapipeFiles(): Plugin {
  const here = dirname(fileURLToPath(import.meta.url));
  const from = resolve(here, 'node_modules/@mediapipe/tasks-vision/wasm');
  const files = [
    'vision_wasm_internal.js',
    'vision_wasm_internal.wasm',
    'vision_wasm_nosimd_internal.js',
    'vision_wasm_nosimd_internal.wasm',
  ];
  return {
    name: 'mediapipe-files',
    apply: 'build',
    writeBundle(options) {
      const to = resolve(options.dir ?? 'dist', 'mediapipe');
      mkdirSync(to, { recursive: true });
      for (const f of files) copyFileSync(resolve(from, f), resolve(to, f));
    },
  };
}

/**
 * Which build this is: the version from the root package.json (raised in CHANGELOG.md with
 * each update), when it was built and from which commit. Shown at the bottom of «Ещё», and
 * written to /version.json so a running app can see that a newer one is out.
 */
const here = dirname(fileURLToPath(import.meta.url));
const BUILD = {
  version: (
    JSON.parse(readFileSync(resolve(here, '../../package.json'), 'utf8')) as { version: string }
  ).version,
  built: new Date().toISOString(),
  commit: (() => {
    if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
    try {
      return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim();
    } catch {
      return '';
    }
  })(),
};

function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    writeBundle(options) {
      writeFileSync(resolve(options.dir ?? 'dist', 'version.json'), JSON.stringify(BUILD));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), mediapipeFiles(), versionFile()],
  define: { __BUILD__: JSON.stringify(BUILD) },
  server: {
    // `pnpm dev:worker` serves the API on :8787; the Mini App dev server proxies to it.
    proxy: {
      '/api': 'http://localhost:8787',
      '/health': 'http://localhost:8787',
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
