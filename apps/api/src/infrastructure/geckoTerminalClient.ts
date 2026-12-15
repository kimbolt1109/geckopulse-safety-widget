import type { DexMarketPort, DexTokenMarket } from "@/domain/safetyService";
import { NotFoundError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";

import { asRecord, positiveOrNull, readNestedNumber, readNumber, readString } from "./jsonFields";
import { fetchUpstreamJson } from "./upstreamFetch";

const BASE_URL = "https://api.geckoterminal.com/api/v2";

export interface GeckoTerminalClientOptions {
  logger: Logger;
  retryBaseDelayMs?: number;
}

/**
 * Reads `data.attributes` of a GeckoTerminal token document. Every figure arrives as a
 * string (`"price_usd":"0.000001661085915"`), and `null` for tokens whose pools are too
 * new to have reserves, volume or a market cap.
 */
export function parseGeckoTerminalToken(payload: unknown): DexTokenMarket | null {
  const attributes = asRecord(asRecord(asRecord(payload)?.data)?.attributes);
  if (attributes === null) return null;

  return {
    symbol: readString(attributes, "symbol"),
    name: readString(attributes, "name"),
    priceUsd: positiveOrNull(readNumber(attributes.price_usd)),
    marketCapUsd: positiveOrNull(readNumber(attributes.market_cap_usd)),
    fullyDilutedValuationUsd: positiveOrNull(readNumber(attributes.fdv_usd)),
    volume24hUsd: readNestedNumber(attributes, ["volume_usd", "h24"]),
    poolReservesUsd: readNumber(attributes.total_reserve_in_usd),
  };
}

/** Keyless GeckoTerminal client: DEX pool reserves for any Solana token that has a pool. */
export class GeckoTerminalClient implements DexMarketPort {
  constructor(private readonly options: GeckoTerminalClientOptions) {}

  async fetchDexToken(mint: string): Promise<DexTokenMarket | null> {
    const url = new URL(`${BASE_URL}/networks/solana/tokens/${encodeURIComponent(mint)}`);
    let payload: unknown;
    try {
      payload = await fetchUpstreamJson(url, {
        provider: "GeckoTerminal",
        subject: `token ${mint}`,
        headers: { accept: "application/json" },
        retryBaseDelayMs: this.options.retryBaseDelayMs,
      });
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }

    const token = parseGeckoTerminalToken(payload);
    this.options.logger.debug("geckoterminal token fetched", {
      mint,
      reservesUsd: token?.poolReservesUsd ?? null,
    });
    return token;
  }
}
