/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEV_INIT_DATA?: string;
}

/** This build: version (root package.json), build time (ISO) and commit (vite.config.ts). */
declare const __BUILD__: { version: string; built: string; commit: string };
