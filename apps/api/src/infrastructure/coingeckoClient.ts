import type { LiquiditySource, PresetTokenSummary, TokenMarketSnapshot } from "@geckopulse/core";

import type { CoinGeckoApiTier } from "@/config";
import { LIVE_FEATURED_TOKENS } from "@/domain/liveFeaturedTokens";
import type { DexMarketPort, DexTokenMarket, MarketDataPort } from "@/domain/safetyService";
import { NotFoundError, UpstreamServiceError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";

import { parseCoinGeckoCoin, parseCoinGeckoMarketRows } from "./coingeckoPayloads";
import type { CoinGeckoCoin } from "./coingeckoPayloads";
import { fetchUpstreamJson } from "./upstreamFetch";

const PUBLIC_BASE_URL = "https://api.coingecko.com/api/v3";
const PRO_BASE_URL = "https://pro-api.coingecko.com/api/v3";
const CACHE_TTL_MS = 60_000;
const FEATURED_CACHE_TTL_MS = 300_000;

/**
 * Fallback depth when GeckoTerminal published no pool reserves for a mint CoinGecko
 * does list: 24 h volume times this ratio. It is a proxy, and the snapshot says so
 * (`liquiditySource: "volume-proxy"`). Live BONK showed it overstating depth 13x.
 */
const LIQUIDITY_VOLUME_RATIO = 0.4;

export interface CoinGeckoClientOptions {
  /** Required for the demo and pro tiers; ignored (never sent) on the public tier. */
  apiKey: string | null;
  tier: CoinGeckoApiTier;
  logger: Logger;
  /** Pool reserves and the fallback market for tokens CoinGecko does not list. */
  dex?: DexMarketPort;
  retryBaseDelayMs?: number;
}

interface CachedValue<T> {
  expiresAt: number;
  value: T;
}

function baseUrlFor(tier: CoinGeckoApiTier): string {
  return tier === "pro" ? PRO_BASE_URL : PUBLIC_BASE_URL;
}

/** The auth header for the tier, or none on the keyless public host. */
function authHeaders(tier: CoinGeckoApiTier, apiKey: string | null): Record<string, string> {
  if (apiKey === null || tier === "public") return {};
  return tier === "pro" ? { "x-cg-pro-api-key": apiKey } : { "x-cg-demo-api-key": apiKey };
}

function resolveLiquidity(
  reservesUsd: number | null,
  volume24hUsd: number | null,
): { liquidityUsd: number; source: LiquiditySource } {
  if (reservesUsd !== null)
    return { liquidityUsd: Math.round(reservesUsd), source: "pool-reserves" };
  if (volume24hUsd !== null && volume24hUsd > 0) {
    return {
      liquidityUsd: Math.round(volume24hUsd * LIQUIDITY_VOLUME_RATIO),
      source: "volume-proxy",
    };
  }
  return { liquidityUsd: 0, source: "unavailable" };
}

/**
 * Real CoinGecko v3 client. It runs keyless on the public host or with a demo/pro key,
 * caches in memory, backs off on HTTP 429, and merges in GeckoTerminal pool reserves
 * (and a market for tokens CoinGecko does not list) when a DEX port is supplied.
 */
export class CoinGeckoClient implements MarketDataPort {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;
  private readonly marketCache = new Map<string, CachedValue<TokenMarketSnapshot>>();
  private featuredCache: CachedValue<PresetTokenSummary[]> | null = null;

  constructor(private readonly options: CoinGeckoClientOptions) {
    this.baseUrl = baseUrlFor(options.tier);
    this.headers = { accept: "application/json", ...authHeaders(options.tier, options.apiKey) };
  }

  async listFeaturedTokens(): Promise<PresetTokenSummary[]> {
    if (this.featuredCache !== null && this.featuredCache.expiresAt > Date.now()) {
      return this.featuredCache.value;
    }

    const url = new URL(`${this.baseUrl}/coins/markets`);
    url.searchParams.set("vs_currency", "usd");
    url.searchParams.set("ids", LIVE_FEATURED_TOKENS.map((token) => token.coingeckoId).join(","));
    url.searchParams.set("order", "market_cap_desc");
    url.searchParams.set("per_page", String(LIVE_FEATURED_TOKENS.length));
    url.searchParams.set("page", "1");

    const rows = parseCoinGeckoMarketRows(await this.request(url, "featured tokens"));
    if (rows === null) {
      throw new UpstreamServiceError("CoinGecko /coins/markets did not return a list");
    }

    const tokens: PresetTokenSummary[] = [];
    for (const row of rows) {
      const featured = LIVE_FEATURED_TOKENS.find((token) => token.coingeckoId === row.id);
      if (featured === undefined) continue;
      tokens.push({
        mint: featured.mint,
        symbol: row.symbol.toUpperCase(),
        name: row.name,
        archetype: null,
        tagline:
          row.marketCapRank === null
            ? "Listed on CoinGecko; no market cap rank published."
            : `CoinGecko market cap rank #${row.marketCapRank}.`,
      });
    }

    this.featuredCache = { expiresAt: Date.now() + FEATURED_CACHE_TTL_MS, value: tokens };
    return tokens;
  }

  async fetchTokenMarket(mint: string): Promise<TokenMarketSnapshot> {
    const cached = this.marketCache.get(mint);
    if (cached !== undefined && cached.expiresAt > Date.now()) return cached.value;

    const [coinResult, dexResult] = await Promise.allSettled([
      this.fetchCoin(mint),
      this.fetchDex(mint),
    ]);
    const coin = coinResult.status === "fulfilled" ? coinResult.value : null;
    const dex = dexResult.status === "fulfilled" ? dexResult.value : null;
    if (dexResult.status === "rejected") {
      this.options.logger.warn("geckoterminal pool data unavailable", {
        mint,
        detail: dexResult.reason instanceof Error ? dexResult.reason.message : "unknown",
      });
    }
    if (coinResult.status === "rejected" && dex !== null) {
      this.options.logger.warn("coingecko unavailable; serving the geckoterminal market", {
        mint,
        detail: coinResult.reason instanceof Error ? coinResult.reason.message : "unknown",
      });
    }

    if (coin === null && dex === null) {
      if (coinResult.status === "rejected") throw coinResult.reason;
      if (dexResult.status === "rejected") throw dexResult.reason;
      throw new NotFoundError(`neither CoinGecko nor GeckoTerminal has a market for ${mint}`);
    }

    const value = this.mergeSnapshot(mint, coin, dex);
    this.marketCache.set(mint, { expiresAt: Date.now() + CACHE_TTL_MS, value });
    this.options.logger.debug("market fetched", {
      mint,
      source: value.dataSource,
      depth: value.liquiditySource,
    });
    return value;
  }

  /** The CoinGecko coin for a Solana contract, or null when CoinGecko does not list it. */
  private async fetchCoin(mint: string): Promise<CoinGeckoCoin | null> {
    const url = new URL(`${this.baseUrl}/coins/solana/contract/${encodeURIComponent(mint)}`);
    url.searchParams.set("localization", "false");
    url.searchParams.set("tickers", "false");
    url.searchParams.set("community_data", "false");
    url.searchParams.set("developer_data", "false");
    url.searchParams.set("sparkline", "false");

    let payload: unknown;
    try {
      payload = await this.request(url, `market for ${mint}`);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
    const coin = parseCoinGeckoCoin(payload);
    if (coin === null) {
      throw new UpstreamServiceError(`CoinGecko returned no coin object for ${mint}`);
    }
    return coin;
  }

  private async fetchDex(mint: string): Promise<DexTokenMarket | null> {
    return this.options.dex === undefined ? null : this.options.dex.fetchDexToken(mint);
  }

  private mergeSnapshot(
    mint: string,
    coin: CoinGeckoCoin | null,
    dex: DexTokenMarket | null,
  ): TokenMarketSnapshot {
    const volume24hUsd = coin !== null ? coin.volume24hUsd : (dex?.volume24hUsd ?? null);
    const priceUsd = coin?.priceUsd ?? dex?.priceUsd ?? null;
    if (priceUsd === null) {
      throw new NotFoundError(`no USD price is published for ${mint}`);
    }
    const liquidity = resolveLiquidity(dex?.poolReservesUsd ?? null, volume24hUsd);

    return {
      mint,
      symbol: (coin?.symbol || dex?.symbol || "").toUpperCase(),
      name: coin?.name || dex?.name || "",
      priceUsd,
      marketCapUsd: coin !== null ? coin.marketCapUsd : (dex?.marketCapUsd ?? null),
      fullyDilutedValuationUsd:
        coin !== null ? coin.fullyDilutedValuationUsd : (dex?.fullyDilutedValuationUsd ?? null),
      volume24hUsd: volume24hUsd ?? 0,
      liquidityUsd: liquidity.liquidityUsd,
      priceChange24hPct: coin?.priceChange24hPct ?? null,
      observedAt: new Date().toISOString(),
      liquiditySource: liquidity.source,
      dataSource: coin !== null ? "coingecko" : "geckoterminal",
    };
  }

  private request(url: URL, subject: string): Promise<unknown> {
    return fetchUpstreamJson(url, {
      provider: "CoinGecko",
      subject,
      headers: this.headers,
      retryBaseDelayMs: this.options.retryBaseDelayMs,
    });
  }
}
