/**
 * Domain models for GeckoPulse Mini: pre-swap tail-risk scores for Solana
 * mints (SPL Token and Token-2022) plus the Solana Actions receipt shapes
 * a Blink client exchanges with this service.
 */

/** Traffic-light verdict. Ordered from best to worst. */
export type SafetyGrade = "SAFE" | "CAUTION" | "HIGH_RISK" | "CRITICAL";

/** How much a single signal moves the final verdict. */
export type RiskSeverity = "INFO" | "CAUTION" | "WARNING" | "CRITICAL";

/** Stable identifiers so the UI and the receipt can refer to a signal. */
export type RiskSignalCode =
  | "MINT_AUTHORITY_ACTIVE"
  | "FREEZE_AUTHORITY_ACTIVE"
  | "PERMANENT_DELEGATE_ACTIVE"
  | "TRANSFER_FEE_ACTIVE"
  | "TRANSFER_FEE_ZERO"
  | "FDV_OVERHANG"
  | "FDV_CAUTION"
  | "HOLDER_CONCENTRATION"
  | "HOLDER_CONCENTRATION_WATCH"
  | "HOLDER_DATA_UNAVAILABLE"
  | "FDV_DATA_UNAVAILABLE"
  | "LIQUIDITY_THIN"
  | "LIQUIDITY_WATCH"
  | "LIQUIDITY_UNAVAILABLE"
  | "TURNOVER_ILLIQUID"
  | "IMPACT_HIGH"
  | "IMPACT_ELEVATED";

/** One deterministic finding behind the score. */
export interface RiskSignal {
  code: RiskSignalCode;
  severity: RiskSeverity;
  title: string;
  detail: string;
  /** Points removed from the composite score (0-100). */
  penalty: number;
}

/** Where the pool-depth figure of a market snapshot came from. */
export type LiquiditySource =
  /** GeckoTerminal `total_reserve_in_usd`: the USD reserves of the token's pools. */
  | "pool-reserves"
  /** 24 h volume times a fixed ratio; only used when no reserves were published. */
  | "volume-proxy"
  /** Nothing was published, so depth is 0 and the token is scored as having none. */
  | "unavailable"
  /** A recorded fixture value. */
  | "recorded";

/** Which upstream supplied the market facts of a snapshot. */
export type MarketDataSource = "coingecko" | "geckoterminal" | "recorded";

/** Market facts, as published by CoinGecko for a Solana contract address. */
export interface TokenMarketSnapshot {
  mint: string;
  symbol: string;
  name: string;
  priceUsd: number;
  /** null when no market cap is published or CoinGecko reports 0 (unverified circulating supply). */
  marketCapUsd: number | null;
  /** Fully diluted valuation: market cap once every token is unlocked. null when not published. */
  fullyDilutedValuationUsd: number | null;
  volume24hUsd: number;
  /** Pool depth estimate used to price the swap impact. */
  liquidityUsd: number;
  /** null when the upstream publishes no 24 h price change. */
  priceChange24hPct: number | null;
  observedAt: string;
  /** Provenance of `liquidityUsd`; absent on snapshots built without it. */
  liquiditySource?: LiquiditySource;
  /** Provenance of the market facts; absent on snapshots built without it. */
  dataSource?: MarketDataSource;
}

export type TokenProgram = "spl-token" | "token-2022";

/** Token-2022 transfer-fee extension state. */
export interface TransferFeeConfig {
  /** Fee charged on every transfer, in basis points (100 = 1%). */
  feeBps: number;
  /** Hard cap on the fee, in raw base units. */
  maxFeeRaw: string;
}

/** On-chain mint account facts read over Solana RPC. */
export interface SplMintSecurity {
  mint: string;
  tokenProgram: TokenProgram;
  decimals: number;
  supplyRaw: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  permanentDelegate: string | null;
  transferFeeConfig: TransferFeeConfig | null;
  /** Raw Token-2022 extension names, e.g. "transfer-fee". */
  extensions: readonly string[];
  /**
   * Share of supply held by the ten largest accounts, or null when the
   * data source cannot measure it.
   */
  top10HolderPct: number | null;
  inspectedAt: string;
}

export type LiquidityDepth = "DEEP" | "MODERATE" | "THIN" | "FRAGILE";

/** What one swap of `tradeUsd` does to the pool. */
export interface SwapImpactEstimate {
  tradeUsd: number;
  liquidityUsd: number;
  /** Constant-product price impact, in basis points. */
  estimatedSlippageBps: number;
  /** Trade size as a percentage of the pool depth. */
  tradeToLiquidityPct: number;
  depth: LiquidityDepth;
}

/** The full pre-swap verdict for one mint at one trade size. */
export interface TailRiskReport {
  mint: string;
  symbol: string;
  name: string;
  grade: SafetyGrade;
  /** Composite 0-100 score; higher is safer. */
  score: number;
  headline: string;
  signals: RiskSignal[];
  swapImpact: SwapImpactEstimate;
  /** Fully diluted valuation divided by market cap, or null when either is not published. */
  fdvToMarketCapRatio: number | null;
  top10HolderPct: number | null;
  tradeUsd: number;
  market: TokenMarketSnapshot;
  spl: SplMintSecurity;
  /** Timestamp of the market data this verdict was computed from. */
  observedAt: string;
}

/** The subset of a Solana Actions GET response that is plain metadata. */
export interface SolanaActionSpec {
  title: string;
  /** Absolute URL of the action icon. */
  icon: string;
  description: string;
  label: string;
  disabled: boolean;
}

/** One entry of `links.actions`. The payload emits `type: "transaction"` on every link today;
 * the `X-Action-Version` header currently advertises 2.2 — spec-version reconciliation is
 * tracked as ND-3 in wave15-fz-blink. */
export interface SolanaActionLink {
  type: "transaction";
  label: string;
  href: string;
}

/** Solana Actions v2 `GET` payload. */
export interface SolanaActionGetResponse extends SolanaActionSpec {
  type: "action";
  links: { actions: SolanaActionLink[] };
}

/** Solana Actions v2 `POST` payload carrying a base64 transaction. */
export interface SolanaActionPostResponse {
  type: "transaction";
  transaction: string;
  message: string;
}

/** Which fixture scenario a preset token is recorded for. */
export type PresetTokenArchetype =
  "LIQUID" | "LONG_TAIL" | "UNLOCK_OVERHANG" | "DANGEROUS_TOKEN_2022";

/** A token offered in the quick-select list. */
export interface PresetTokenSummary {
  mint: string;
  symbol: string;
  name: string;
  /** null for lists discovered live rather than curated. */
  archetype: PresetTokenArchetype | null;
  tagline: string;
}
