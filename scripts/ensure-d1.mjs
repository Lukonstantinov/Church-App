#!/usr/bin/env node
/**
 * CI helper: makes sure the D1 database for an environment exists (creating it in
 * Western Europe on first deploy) and writes its id into apps/worker/wrangler.jsonc
 * in the CI working copy. Requires CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID.
 *
 * Also the key-value store for big files (binding FILES, lib/downloads.ts). When it can't
 * be made (a token without «Workers KV Storage: Edit») the binding is left out and the
 * Worker keeps those files in D1 — the deploy goes on either way.
 *
 *   node scripts/ensure-d1.mjs staging|production
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const envName = process.argv[2];
if (!['staging', 'production'].includes(envName)) {
  console.error('usage: ensure-d1.mjs staging|production');
  process.exit(1);
}
const workerDir = path.join(import.meta.dirname, '..', 'apps', 'worker');
const dbName = `church-app-${envName}`;
const placeholder = `__D1_ID_${envName.toUpperCase()}__`;

const wrangler = (...args) =>
  execFileSync('pnpm', ['exec', 'wrangler', ...args], { cwd: workerDir, encoding: 'utf8' });

const list = JSON.parse(wrangler('d1', 'list', '--json'));
let db = list.find((d) => d.name === dbName);
if (!db) {
  console.log(`Creating D1 database ${dbName} (location: weur)…`);
  wrangler('d1', 'create', dbName, '--location', 'weur');
  db = JSON.parse(wrangler('d1', 'list', '--json')).find((d) => d.name === dbName);
}
if (!db?.uuid) throw new Error(`Could not find or create D1 database ${dbName}`);

const configPath = path.join(workerDir, 'wrangler.jsonc');
const config = readFileSync(configPath, 'utf8');
if (!config.includes(placeholder)) throw new Error(`${placeholder} not found in wrangler.jsonc`);
let next = config.replace(placeholder, db.uuid);
console.log(`D1 ${dbName} → ${db.uuid}`);

const kvName = `church-app-${envName}-files`;
const kvPlaceholder = `__KV_ID_${envName.toUpperCase()}__`;
const findKv = () =>
  JSON.parse(wrangler('kv', 'namespace', 'list')).find((n) => n.title === kvName);
try {
  let kv = findKv();
  if (!kv) {
    console.log(`Creating KV namespace ${kvName}…`);
    wrangler('kv', 'namespace', 'create', kvName);
    kv = findKv();
  }
  if (!kv?.id) throw new Error('not found after creating');
  next = next.replace(kvPlaceholder, kv.id);
  console.log(`KV ${kvName} → ${kv.id}`);
} catch (err) {
  // Without the store big files go to D1: slower, but the app works.
  console.warn(
    `::warning::No KV namespace ${kvName} (${err.message.split('\n')[0]}); big files stay in D1`,
  );
  next = next.replace(new RegExp(`^.*"kv_namespaces".*${kvPlaceholder}.*\\n`, 'm'), '');
}
if (next.includes(kvPlaceholder)) throw new Error(`${kvPlaceholder} still in wrangler.jsonc`);
writeFileSync(configPath, next);
