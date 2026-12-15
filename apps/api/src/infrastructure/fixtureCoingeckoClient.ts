import type {
  PresetTokenArchetype,
  PresetTokenSummary,
  TokenMarketSnapshot,
} from "@geckopulse/core";

import { findPresetToken, PRESET_TOKENS } from "@/domain/presetMints";
import type { MarketDataPort } from "@/domain/safetyService";
import { NotFoundError } from "@/lib/errors";

/** Recorded observation time, so fixture reports are byte-identical. */
export const FIXTURE_OBSERVED_AT = "2026-12-01T09:00:00.000Z";

type MarketNumbers = Pick<
  TokenMarketSnapshot,
  | "priceUsd"
  | "marketCapUsd"
  | "fullyDilutedValuationUsd"
  | "volume24hUsd"
  | "liquidityUsd"
  | "priceChange24hPct"
>;

const FIXTURE_MARKETS: Record<PresetTokenArchetype, MarketNumbers> = {
  LIQUID: {
    priceUsd: 1.0,
    marketCapUsd: 48_500_000,
    fullyDilutedValuationUsd: 48_500_000,
    volume24hUsd: 3_120_000,
    liquidityUsd: 6_800_000,
    priceChange24hPct: 0.02,
  },
  LONG_TAIL: {
    priceUsd: 0.0412,
    marketCapUsd: 1_840_000,
    fullyDilutedValuationUsd: 2_420_000,
    volume24hUsd: 11_900,
    liquidityUsd: 24_000,
    priceChange24hPct: -3.4,
  },
  UNLOCK_OVERHANG: {
    priceUsd: 0.0048,
    marketCapUsd: 11_900_000,
    fullyDilutedValuationUsd: 402_000_000,
    volume24hUsd: 268_000,
    liquidityUsd: 186_000,
    priceChange24hPct: 7.5,
  },
  DANGEROUS_TOKEN_2022: {
    priceUsd: 1.004,
    marketCapUsd: 8_300_000,
    fullyDilutedValuationUsd: 8_300_000,
    volume24hUsd: 4_100,
    liquidityUsd: 96_000,
    priceChange24hPct: -0.6,
  },
};

function buildSnapshot(token: PresetTokenSummary): TokenMarketSnapshot {
  const numbers = FIXTURE_MARKETS[token.archetype ?? "LIQUID"];
  return {
    mint: token.mint,
    symbol: token.symbol,
    name: token.name,
    ...numbers,
    observedAt: FIXTURE_OBSERVED_AT,
  };
}

/**
 * Recorded CoinGecko responses. Deterministic and offline, so the console,
 * the tests, and the demo all show the same four contrasting markets.
 */
export class FixtureCoinGeckoClient implements MarketDataPort {
  async listFeaturedTokens(): Promise<PresetTokenSummary[]> {
    return [...PRESET_TOKENS];
  }

  async fetchTokenMarket(mint: string): Promise<TokenMarketSnapshot> {
    const token = findPresetToken(mint);
    if (token === undefined) {
      throw new NotFoundError(`no recorded CoinGecko Solana market for mint ${mint}`);
    }
    return buildSnapshot(token);
  }
}
