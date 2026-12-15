import { asRecord, positiveOrNull, readNestedNumber, readNumber, readString } from "./jsonFields";

/** The facts the product reads from `/coins/solana/contract/{mint}`. */
export interface CoinGeckoCoin {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  /** null when absent or 0: CoinGecko reports 0 for an unverified circulating supply. */
  marketCapUsd: number | null;
  /** null when `fully_diluted_valuation` is `{}`, has no `usd`, or is 0. */
  fullyDilutedValuationUsd: number | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
}

/** One `/coins/markets` row, reduced to what the featured list shows. */
export interface CoinGeckoMarketRow {
  id: string;
  symbol: string;
  name: string;
  /** null for coins CoinGecko lists but does not rank (a live row has `market_cap_rank: null`). */
  marketCapRank: number | null;
}

export function parseCoinGeckoCoin(payload: unknown): CoinGeckoCoin | null {
  const record = asRecord(payload);
  if (record === null) return null;
  const marketData = asRecord(record.market_data);

  return {
    id: readString(record, "id"),
    symbol: readString(record, "symbol"),
    name: readString(record, "name"),
    priceUsd: positiveOrNull(readNestedNumber(marketData, ["current_price", "usd"])),
    marketCapUsd: positiveOrNull(readNestedNumber(marketData, ["market_cap", "usd"])),
    fullyDilutedValuationUsd: positiveOrNull(
      readNestedNumber(marketData, ["fully_diluted_valuation", "usd"]),
    ),
    volume24hUsd: readNestedNumber(marketData, ["total_volume", "usd"]),
    priceChange24hPct: readNumber(marketData?.price_change_percentage_24h),
  };
}

/** Rows without a string `id` are dropped; the rest keep their order. */
export function parseCoinGeckoMarketRows(payload: unknown): CoinGeckoMarketRow[] | null {
  if (!Array.isArray(payload)) return null;

  const rows: CoinGeckoMarketRow[] = [];
  for (const entry of payload) {
    const record = asRecord(entry);
    if (record === null) continue;
    const id = readString(record, "id");
    if (id === "") continue;
    rows.push({
      id,
      symbol: readString(record, "symbol"),
      name: readString(record, "name"),
      marketCapRank: readNumber(record.market_cap_rank),
    });
  }
  return rows;
}
