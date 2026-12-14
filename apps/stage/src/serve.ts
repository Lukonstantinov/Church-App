import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Core, lanAddresses } from './core/server';

/**
 * Stage without Electron — the fallback if the desktop app ever won't start: the same core
 * under Node, then open the printed address in Chrome (full screen: Chrome --kiosk).
 *   pnpm --filter stage serve           (data in ./stage-data, or STAGE_DATA)
 */
const here = dirname(fileURLToPath(import.meta.url));
const core = new Core({
  dataDir: resolve(process.env.STAGE_DATA ?? 'stage-data'),
  uiDir: join(here, '..', 'dist', 'ui'),
  port: Number(process.env.STAGE_PORT) || undefined,
  version: process.env.npm_package_version,
});
await core.start();
const base = `http://127.0.0.1:${core.port}`;
console.log(`\nConsole (this PC, operator): ${base}/console#key=${core.auth.localKey}`);
console.log(`Wall picture (full screen / OBS): ${base}/output`);
for (const a of lanAddresses())
  console.log(`Tablets on the network: http://${a}:${core.port}/pair`);
const quit = () => void core.stop().then(() => process.exit(0));
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
