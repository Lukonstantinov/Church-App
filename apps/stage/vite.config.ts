import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const here = dirname(fileURLToPath(import.meta.url));
const fontsFrom = resolve(here, '../webapp/public/fonts');
/** The console's typefaces, taken from the church app's own copies: nothing loads from the internet. */
const FONTS = /^(oswald|onest|tektur)-.*\.woff2$|^LICENSE\.md$/;

function fonts(): Plugin {
  return {
    name: 'stage-fonts',
    configureServer(server) {
      server.middlewares.use('/fonts', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '');
        if (!FONTS.test(name)) return next();
        res.setHeader('content-type', 'font/woff2');
        res.end(readFileSyncSafe(resolve(fontsFrom, name)));
      });
    },
    writeBundle(options) {
      const to = resolve(options.dir ?? 'dist/ui', 'fonts');
      mkdirSync(to, { recursive: true });
      for (const f of readdirSync(fontsFrom))
        if (FONTS.test(f)) copyFileSync(resolve(fontsFrom, f), resolve(to, f));
    },
  };
}
function readFileSyncSafe(p: string) {
  try {
    return readFileSync(p);
  } catch {
    return Buffer.alloc(0);
  }
}

export default defineConfig({
  root: resolve(here, 'src/ui'),
  base: '/',
  plugins: [react(), fonts()],
  build: {
    outDir: resolve(here, 'dist/ui'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    // One local file: its size costs nothing offline.
    chunkSizeWarningLimit: 4000,
  },
  server: {
    port: 5180,
    proxy: {
      '/api': 'http://127.0.0.1:7340',
      '/media': 'http://127.0.0.1:7340',
      '/ws': { target: 'ws://127.0.0.1:7340', ws: true },
    },
  },
});
