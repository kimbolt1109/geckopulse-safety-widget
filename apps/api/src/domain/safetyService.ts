import { assessTokenRisk, buildSafetyActionMemoText, validateSolanaMint } from "@geckopulse/core";
import type {
  PresetTokenSummary,
  SplMintSecurity,
  TailRiskReport,
  TokenMarketSnapshot,
} from "@geckopulse/core";

import { ValidationError } from "@/lib/errors";

/** Market data source (CoinGecko, live or recorded). */
export interface MarketDataPort {
  listFeaturedTokens(): Promise<PresetTokenSummary[]>;
  fetchTokenMarket(mint: string): Promise<TokenMarketSnapshot>;
}

/**
 * Token market facts as seen through DEX pools (GeckoTerminal). Every figure is nullable
 * because fresh pools publish no reserves, volume or market cap. This is also the only
 * source for tokens CoinGecko has no coin page for.
 */
export interface DexTokenMarket {
  symbol: string;
  name: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fullyDilutedValuationUsd: number | null;
  volume24hUsd: number | null;
  /** Sum of the USD reserves of the token's pools: the real depth a swap trades against. */
  poolReservesUsd: number | null;
}

export interface DexMarketPort {
  /** null when the token has no known pool. */
  fetchDexToken(mint: string): Promise<DexTokenMarket | null>;
}

export interface ReceiptTransactionInput {
  mint: string;
  /** The wallet asking to record the receipt. */
  account: string;
  memo: string;
}

/** What a devnet/local simulation said about the receipt transaction. */
export interface ReceiptSimulation {
  ok: boolean;
  unitsConsumed: number | null;
  error: string | null;
}

/** On-chain mint inspection (Solana RPC, live or recorded). */
export interface SolanaInspectorPort {
  inspectMint(mint: string): Promise<SplMintSecurity>;
  /** Serializes a Memo v2 receipt transaction to base64. */
  buildReceiptTransaction(input: ReceiptTransactionInput): Promise<string>;
  /** Optional preflight; only a real RPC connection can offer it. */
  simulateReceipt?(transactionBase64: string): Promise<ReceiptSimulation>;
}

/** Everything the action route needs to answer a POST. */
export interface SafetyReceipt {
  report: TailRiskReport;
  transactionBase64: string;
  memoText: string;
  simulation: ReceiptSimulation | null;
}

export const DEFAULT_TRADE_USD = 1_000;
export const MIN_TRADE_USD = 1;
export const MAX_TRADE_USD = 10_000_000;

const ADDRESS_HINT = "a base58 Solana address that decodes to 32 bytes";

/**
 * Parse and bound a trade size. Accepts a raw query string, a JSON number,
 * or nothing at all (which falls back to DEFAULT_TRADE_USD).
 */
export function parseTradeUsd(raw: unknown): number {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_TRADE_USD;

  const value =
    typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : Number.NaN;
  if (!Number.isFinite(value)) {
    throw new ValidationError(
      `tradeUsd must be a number between ${MIN_TRADE_USD} and ${MAX_TRADE_USD}`,
    );
  }
  if (value < MIN_TRADE_USD || value > MAX_TRADE_USD) {
    throw new ValidationError(`tradeUsd must be between ${MIN_TRADE_USD} and ${MAX_TRADE_USD}`);
  }
  return Math.round(value);
}

function requireAddress(value: string, label: string): string {
  if (!validateSolanaMint(value)) {
    throw new ValidationError(`${label} must be ${ADDRESS_HINT}`);
  }
  return value;
}

/**
 * Orchestrates the ports: one verdict per mint and trade size, plus the
 * Solana Actions receipt that records it on chain.
 */
export class SafetyService {
  constructor(
    private readonly market: MarketDataPort,
    private readonly inspector: SolanaInspectorPort,
  ) {}

  async listFeaturedTokens(): Promise<PresetTokenSummary[]> {
    return this.market.listFeaturedTokens();
  }

  async auditToken(mint: string, tradeUsd: number = DEFAULT_TRADE_USD): Promise<TailRiskReport> {
    const address = requireAddress(mint, "mint");
    if (!Number.isFinite(tradeUsd) || tradeUsd <= 0) {
      throw new ValidationError(`tradeUsd must be a positive number up to ${MAX_TRADE_USD}`);
    }

    const [marketSnapshot, splSecurity] = await Promise.all([
      this.market.fetchTokenMarket(address),
      this.inspector.inspectMint(address),
    ]);

    return assessTokenRisk(marketSnapshot, splSecurity, tradeUsd);
  }

  async createSafetyActionReceipt(
    mint: string,
    accountPubkey: string,
    tradeUsd: number = DEFAULT_TRADE_USD,
  ): Promise<SafetyReceipt> {
    const account = requireAddress(accountPubkey, "account");
    const report = await this.auditToken(mint, tradeUsd);
    const memoText = buildSafetyActionMemoText(report, account);

    const transactionBase64 = await this.inspector.buildReceiptTransaction({
      mint: report.mint,
      account,
      memo: memoText,
    });
    const simulation =
      this.inspector.simulateReceipt === undefined
        ? null
        : await this.inspector.simulateReceipt(transactionBase64);

    return { report, transactionBase64, memoText, simulation };
  }
}
