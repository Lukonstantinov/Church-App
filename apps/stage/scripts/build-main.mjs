import { build } from 'esbuild';

// The main process in one file: the core, ws and all, so the installer needs no node_modules.
await build({
  entryPoints: ['src/electron/main.ts'],
  outfile: 'dist/electron/main.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: true,
  // ws can use these native speed-ups when present; without them it works the same.
  external: ['electron', 'bufferutil', 'utf-8-validate'],
  logLevel: 'info',
});
