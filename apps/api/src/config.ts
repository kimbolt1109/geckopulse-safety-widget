import { ConfigError } from "@/lib/errors";
import { isLogLevel } from "@/lib/logger";

export type DataMode = "fixture" | "live";
/**
 * `public` is the keyless api.coingecko.com host (rate limited, no key header);
 * `demo` and `pro` need `APP_COINGECKO_API_KEY` and send it in their own header.
 */
export type CoinGeckoApiTier = "public" | "demo" | "pro";
/** Which Solana cluster the receipt transactions are built for (CAIP-2 id on the wire). */
export type SolanaCluster = "devnet" | "mainnet-beta" | "testnet";

export interface Config {
  port: number;
  logLevel: string;
  /** `fixture` replays recorded CoinGecko/RPC data; `live` calls the real APIs. */
  dataMode: DataMode;
  /** CoinGecko key. Required for the demo and pro tiers, never defaulted, never logged. */
  coingeckoApiKey: string | null;
  coingeckoApiTier: CoinGeckoApiTier;
  solanaRpcUrl: string;
  solanaCluster: SolanaCluster;
  /** Public origin of this API (no trailing slash), used for Blink icon and link URLs. */
  publicBaseUrl: string | null;
}

const DEFAULT_PORT = 3001;
const DEFAULT_SOLANA_RPC_URL = "https://api.devnet.solana.com";

function parsePort(raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new ConfigError(`APP_PORT must be an integer between 0 and 65535, got "${raw}"`);
  }
  return port;
}

function parseDataMode(raw: string): DataMode {
  if (raw === "fixture" || raw === "live") return raw;
  throw new ConfigError(`APP_DATA_MODE must be "fixture" or "live", got "${raw}"`);
}

function parseTier(raw: string): CoinGeckoApiTier {
  if (raw === "public" || raw === "demo" || raw === "pro") return raw;
  throw new ConfigError(`APP_COINGECKO_API_TIER must be "public", "demo" or "pro", got "${raw}"`);
}

function parseCluster(raw: string): SolanaCluster {
  if (raw === "devnet" || raw === "mainnet-beta" || raw === "testnet") return raw;
  throw new ConfigError(
    `APP_SOLANA_CLUSTER must be "devnet", "mainnet-beta" or "testnet", got "${raw}"`,
  );
}

function parsePublicBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ConfigError(`APP_PUBLIC_BASE_URL must be an absolute URL, got "${trimmed}"`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ConfigError(`APP_PUBLIC_BASE_URL must use http or https, got "${trimmed}"`);
  }
  return url.origin;
}

function parseRpcUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError(`APP_SOLANA_RPC_URL must be an absolute URL, got "${raw}"`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ConfigError(`APP_SOLANA_RPC_URL must use http or https, got "${raw}"`);
  }
  return raw;
}

/**
 * The only module that reads process.env. Called once by the entrypoint; the
 * resulting object is passed down so nothing deeper touches the environment.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const logLevel = env.APP_LOG_LEVEL ?? "info";
  if (!isLogLevel(logLevel)) {
    throw new ConfigError(`APP_LOG_LEVEL must be debug, info, warn, or error, got "${logLevel}"`);
  }

  const dataMode = parseDataMode(env.APP_DATA_MODE ?? "fixture");
  const rawKey = env.APP_COINGECKO_API_KEY?.trim() ?? "";
  const coingeckoApiKey = rawKey === "" ? null : rawKey;

  // No tier named: a key means the demo plan, no key means the keyless public host.
  const rawTier = env.APP_COINGECKO_API_TIER?.trim() ?? "";
  const coingeckoApiTier = parseTier(
    rawTier === "" ? (coingeckoApiKey === null ? "public" : "demo") : rawTier,
  );
  if (dataMode === "live" && coingeckoApiTier !== "public" && coingeckoApiKey === null) {
    throw new ConfigError(
      `APP_COINGECKO_API_KEY is required for APP_COINGECKO_API_TIER=${coingeckoApiTier}; ` +
        'set a key, or use APP_COINGECKO_API_TIER="public" for the keyless rate-limited host',
    );
  }

  return {
    port: parsePort(env.APP_PORT ?? String(DEFAULT_PORT)),
    logLevel,
    dataMode,
    coingeckoApiKey,
    coingeckoApiTier,
    solanaRpcUrl: parseRpcUrl(env.APP_SOLANA_RPC_URL ?? DEFAULT_SOLANA_RPC_URL),
    solanaCluster: parseCluster(env.APP_SOLANA_CLUSTER ?? "devnet"),
    publicBaseUrl: parsePublicBaseUrl(env.APP_PUBLIC_BASE_URL ?? ""),
  };
}
