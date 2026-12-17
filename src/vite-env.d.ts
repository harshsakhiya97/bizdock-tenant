/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  /** Local testing only: which tenant to load when there's no real domain (e.g. tk_9acf…). */
  readonly VITE_TENANT_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** the git branch the app was built / started from (vite.config.ts) */
declare const __GIT_BRANCH__: string
/** the client's live address from deploy.config (e.g. https://pride.viralsakhiya.com/pride/) */
declare const __SITE_URL__: string
