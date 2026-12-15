export interface Config {
  /** Base URL of the @geckopulse/api server. Never a secret. */
  apiBaseUrl: string;
}

/**
 * The one place that reads import.meta.env. The browser bundle only ever
 * learns where the API lives; every upstream key stays on the server.
 */
export function loadConfig(env: ImportMetaEnv = import.meta.env): Config {
  const apiBaseUrl = (env.VITE_API_BASE_URL ?? "http://localhost:3001").replace(/\/+$/, "");
  return { apiBaseUrl };
}

export const config: Config = loadConfig();
