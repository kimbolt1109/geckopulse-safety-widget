import type {
  LiquidityDepth,
  LiquiditySource,
  RiskSignal,
  SafetyGrade,
  SplMintSecurity,
  SwapImpactEstimate,
  TailRiskReport,
  TokenMarketSnapshot,
} from "./models";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map<string, number>(
  BASE58_ALPHABET.split("").map((char, index) => [char, index]),
);

const ADDRESS_BYTE_LENGTH = 32;
const SCORE_MAX = 100;
const CRITICAL_SCORE_CAP = 20;
const FDV_OVERHANG_RATIO = 10;
const FDV_CAUTION_RATIO = 3;
const HOLDER_CRITICAL_PCT = 50;
const HOLDER_WATCH_PCT = 30;
const THIN_LIQUIDITY_USD = 25_000;
const WATCH_LIQUIDITY_USD = 100_000;
const ILLIQUID_TURNOVER = 0.002;
const UNKNOWN_FDV_PENALTY = 6;
const LIQUIDITY_FLOOR_USD = 1;

const GRADE_ORDER: readonly SafetyGrade[] = ["SAFE", "CAUTION", "HIGH_RISK", "CRITICAL"];

const HEADLINES: Record<SafetyGrade, string> = {
  SAFE: "Structure holds up at this trade size. Still verify the mint yourself.",
  CAUTION: "Mixed signals. Size down and read every extension before you sign.",
  HIGH_RISK: "Live tail risk. Treat this as a speculative position, not a store of value.",
  CRITICAL: "Dangerous mint permissions. Do not sign this swap without expert review.",
};

/** Higher is better; used to take the worst of a computed and a forced grade. */
export function gradeRank(grade: SafetyGrade): number {
  return GRADE_ORDER.indexOf(grade);
}

/**
 * True when `mint` is a Base58 address that decodes to exactly 32 bytes,
 * which is what a Solana public key (a mint included) must be.
 */
export function validateSolanaMint(mint: string): boolean {
  if (mint.length < 32 || mint.length > 44) return false;

  let value = 0n;
  let leadingZeros = 0;
  for (const char of mint) {
    const digit = BASE58_INDEX.get(char);
    if (digit === undefined) return false;
    value = value * 58n + BigInt(digit);
  }
  for (const char of mint) {
    if (char !== "1") break;
    leadingZeros += 1;
  }

  let magnitude = 0;
  let remaining = value;
  while (remaining > 0n) {
    remaining /= 256n;
    magnitude += 1;
  }
  return magnitude + leadingZeros === ADDRESS_BYTE_LENGTH;
}

function clampScore(score: number): number {
  if (score < 0) return 0;
  if (score > SCORE_MAX) return SCORE_MAX;
  return Math.round(score);
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function gradeFromScore(score: number): SafetyGrade {
  if (score >= 75) return "SAFE";
  if (score >= 50) return "CAUTION";
  if (score >= 25) return "HIGH_RISK";
  return "CRITICAL";
}

function worstGrade(left: SafetyGrade, right: SafetyGrade): SafetyGrade {
  return gradeRank(left) >= gradeRank(right) ? left : right;
}

/**
 * Constant-product price impact for a swap of `tradeUsd` against a pool of
 * `liquidityUsd`. Always non-negative and non-decreasing in the trade size.
 */
export function estimateSlippageBps(tradeUsd: number, liquidityUsd: number): number {
  const depth = Math.max(liquidityUsd, LIQUIDITY_FLOOR_USD);
  const impact = (tradeUsd / (depth + tradeUsd) / 2) * 10_000;
  return Math.max(0, Math.round(impact));
}

function depthFromTradeShare(tradeToLiquidityPct: number): LiquidityDepth {
  if (tradeToLiquidityPct >= 50) return "FRAGILE";
  if (tradeToLiquidityPct >= 10) return "THIN";
  if (tradeToLiquidityPct >= 1) return "MODERATE";
  return "DEEP";
}

/** 0-30 points, continuous and monotone in the slippage figure. */
function impactPenalty(slippageBps: number): number {
  if (slippageBps < 1) return 0;
  return Math.min(30, Math.round(8 * Math.log10(1 + slippageBps)));
}

export function estimateSwapImpact(tradeUsd: number, liquidityUsd: number): SwapImpactEstimate {
  const depth = Math.max(liquidityUsd, LIQUIDITY_FLOOR_USD);
  const tradeToLiquidityPct = roundTo((tradeUsd / depth) * 100, 2);
  return {
    tradeUsd,
    liquidityUsd: roundTo(depth, 2),
    estimatedSlippageBps: estimateSlippageBps(tradeUsd, depth),
    tradeToLiquidityPct,
    depth: depthFromTradeShare(tradeToLiquidityPct),
  };
}

function mintSignals(spl: SplMintSecurity): RiskSignal[] {
  const signals: RiskSignal[] = [];
  if (spl.mintAuthority !== null) {
    signals.push({
      code: "MINT_AUTHORITY_ACTIVE",
      severity: "CRITICAL",
      title: "Mint authority is still live",
      detail: `${spl.mintAuthority} can mint unlimited new supply whenever it likes.`,
      penalty: 45,
    });
  }
  if (spl.permanentDelegate !== null) {
    signals.push({
      code: "PERMANENT_DELEGATE_ACTIVE",
      severity: "CRITICAL",
      title: "Permanent delegate can move your tokens",
      detail: `${spl.permanentDelegate} can transfer or burn any holder's balance, forever.`,
      penalty: 40,
    });
  }
  if (spl.freezeAuthority !== null) {
    signals.push({
      code: "FREEZE_AUTHORITY_ACTIVE",
      severity: "WARNING",
      title: "Freeze authority is still live",
      detail: `${spl.freezeAuthority} can freeze your token account and lock you out.`,
      penalty: 18,
    });
  }
  return signals;
}

function transferFeeSignals(spl: SplMintSecurity): RiskSignal[] {
  const fee = spl.transferFeeConfig;
  if (fee === null) return [];
  if (fee.feeBps <= 0) {
    return [
      {
        code: "TRANSFER_FEE_ZERO",
        severity: "INFO",
        title: "Transfer-fee extension present at 0 bps",
        detail: "No fee today, but the issuer can raise it up to the configured cap.",
        penalty: 0,
      },
    ];
  }
  return [
    {
      code: "TRANSFER_FEE_ACTIVE",
      severity: fee.feeBps >= 300 ? "WARNING" : "CAUTION",
      title: `Transfer fee of ${roundTo(fee.feeBps / 100, 2)}% on every transfer`,
      detail: `Token-2022 takes ${fee.feeBps} bps out of each transfer, capped at ${fee.maxFeeRaw} base units.`,
      penalty: Math.min(30, Math.max(2, Math.round(fee.feeBps / 25))),
    },
  ];
}

function fdvSignals(ratio: number | null): RiskSignal[] {
  if (ratio === null) {
    return [
      {
        code: "FDV_DATA_UNAVAILABLE",
        severity: "CAUTION",
        title: "Market cap or FDV not published",
        detail:
          "No verified market cap or fully diluted valuation is published for this mint, so unlock overhang cannot be measured. Treat it as unknown, not as clear.",
        penalty: UNKNOWN_FDV_PENALTY,
      },
    ];
  }
  if (ratio > FDV_OVERHANG_RATIO) {
    return [
      {
        code: "FDV_OVERHANG",
        severity: "WARNING",
        title: "Unlock overhang: FDV is far above market cap",
        detail: `Fully diluted valuation is ${roundTo(ratio, 1)}x the market cap, so unlock supply can hit the price.`,
        penalty: 18,
      },
    ];
  }
  if (ratio > FDV_CAUTION_RATIO) {
    return [
      {
        code: "FDV_CAUTION",
        severity: "CAUTION",
        title: "Moderate unlock overhang",
        detail: `Fully diluted valuation is ${roundTo(ratio, 1)}x the market cap.`,
        penalty: 8,
      },
    ];
  }
  return [];
}

function holderSignals(top10HolderPct: number | null): RiskSignal[] {
  if (top10HolderPct === null) {
    return [
      {
        code: "HOLDER_DATA_UNAVAILABLE",
        severity: "INFO",
        title: "Holder concentration unavailable",
        detail: "No holder distribution came back for this mint, so treat it as unknown.",
        penalty: 0,
      },
    ];
  }
  if (top10HolderPct >= HOLDER_CRITICAL_PCT) {
    return [
      {
        code: "HOLDER_CONCENTRATION",
        severity: "WARNING",
        title: "Top 10 accounts hold most of the supply",
        detail: `The ten largest accounts control ${roundTo(top10HolderPct, 1)}% of supply.`,
        penalty: 22,
      },
    ];
  }
  if (top10HolderPct >= HOLDER_WATCH_PCT) {
    return [
      {
        code: "HOLDER_CONCENTRATION_WATCH",
        severity: "CAUTION",
        title: "Concentrated holder base",
        detail: `The ten largest accounts control ${roundTo(top10HolderPct, 1)}% of supply.`,
        penalty: 10,
      },
    ];
  }
  return [];
}

function liquiditySignals(
  liquidityUsd: number,
  turnover: number | null,
  source: LiquiditySource | undefined,
): RiskSignal[] {
  const signals: RiskSignal[] = [];
  if (source === "unavailable") {
    signals.push({
      code: "LIQUIDITY_UNAVAILABLE",
      severity: "WARNING",
      title: "Pool depth not published",
      detail: "No pool reserves came back for this mint, so it is scored as having no depth.",
      penalty: 22,
    });
  } else if (liquidityUsd < THIN_LIQUIDITY_USD) {
    signals.push({
      code: "LIQUIDITY_THIN",
      severity: "WARNING",
      title: "Thin pool depth",
      detail: `Only about $${Math.round(liquidityUsd).toLocaleString("en-US")} of depth absorbs every swap.`,
      penalty: 22,
    });
  } else if (liquidityUsd < WATCH_LIQUIDITY_USD) {
    signals.push({
      code: "LIQUIDITY_WATCH",
      severity: "CAUTION",
      title: "Shallow pool depth",
      detail: `About $${Math.round(liquidityUsd).toLocaleString("en-US")} of depth is not much for a long-tail mint.`,
      penalty: 10,
    });
  }
  if (turnover !== null && turnover < ILLIQUID_TURNOVER) {
    signals.push({
      code: "TURNOVER_ILLIQUID",
      severity: "CAUTION",
      title: "Almost no 24 h turnover",
      detail: `Daily volume is ${roundTo(turnover * 100, 3)}% of market cap, so exits may wait for a buyer.`,
      penalty: 6,
    });
  }
  return signals;
}

function impactSignals(impact: SwapImpactEstimate): RiskSignal[] {
  if (impact.estimatedSlippageBps < 10) return [];
  const penalty = impactPenalty(impact.estimatedSlippageBps);
  const high = impact.estimatedSlippageBps >= 500;
  return [
    {
      code: high ? "IMPACT_HIGH" : "IMPACT_ELEVATED",
      severity: high ? "WARNING" : "CAUTION",
      title: `Estimated slippage of ${roundTo(impact.estimatedSlippageBps / 100, 2)}%`,
      detail: `A $${Math.round(impact.tradeUsd).toLocaleString("en-US")} swap is ${roundTo(impact.tradeToLiquidityPct, 1)}% of pool depth.`,
      penalty,
    },
  ];
}

function floorFromSignals(signals: readonly RiskSignal[]): SafetyGrade {
  let floor: SafetyGrade = "SAFE";
  for (const signal of signals) {
    if (signal.severity === "CRITICAL") floor = worstGrade(floor, "HIGH_RISK");
    else if (signal.severity === "WARNING") floor = worstGrade(floor, "CAUTION");
  }
  return floor;
}

function requireFinite(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a finite number >= 0, got ${String(value)}`);
  }
  return value;
}

/** A published, positive USD figure, or null when the upstream gave none or reported 0. */
function readKnownUsd(value: number | null, field: string): number | null {
  if (value === null) return null;
  const checked = requireFinite(value, field);
  return checked > 0 ? checked : null;
}

/**
 * Pure, deterministic tail-risk assessment. The same inputs always produce
 * the same report; nothing here reads the clock, the network or the config.
 */
export function assessTokenRisk(
  market: TokenMarketSnapshot,
  splSecurity: SplMintSecurity,
  tradeUsd: number,
): TailRiskReport {
  if (!Number.isFinite(tradeUsd) || tradeUsd <= 0) {
    throw new RangeError(`tradeUsd must be a finite number > 0, got ${String(tradeUsd)}`);
  }
  if (!validateSolanaMint(market.mint) || market.mint !== splSecurity.mint) {
    throw new RangeError("market and mint security must describe the same valid Solana mint");
  }

  const marketCap = readKnownUsd(market.marketCapUsd, "marketCapUsd");
  const fdv = readKnownUsd(market.fullyDilutedValuationUsd, "fullyDilutedValuationUsd");
  const liquidityUsd = requireFinite(market.liquidityUsd, "liquidityUsd");
  const volume24h = requireFinite(market.volume24hUsd, "volume24hUsd");

  // An unpublished market cap or FDV is unknown, never "no overhang" and never "zero turnover".
  const fdvToMarketCapRatio =
    marketCap !== null && fdv !== null ? roundTo(fdv / marketCap, 2) : null;
  const turnover = marketCap !== null ? volume24h / marketCap : null;
  const swapImpact = estimateSwapImpact(tradeUsd, liquidityUsd);

  const signals: RiskSignal[] = [
    ...mintSignals(splSecurity),
    ...transferFeeSignals(splSecurity),
    ...fdvSignals(fdvToMarketCapRatio),
    ...holderSignals(splSecurity.top10HolderPct),
    ...liquiditySignals(liquidityUsd, turnover, market.liquiditySource),
    ...impactSignals(swapImpact),
  ];

  const totalPenalty = signals.reduce((sum, signal) => sum + signal.penalty, 0);
  let score = clampScore(SCORE_MAX - totalPenalty);

  const mintAuthorityLive = splSecurity.mintAuthority !== null;
  const delegateLive = splSecurity.permanentDelegate !== null;
  if (mintAuthorityLive && delegateLive) {
    // The combination is unrecoverable: supply can be minted and moved at will.
    score = Math.min(score, CRITICAL_SCORE_CAP);
  }

  let grade = gradeFromScore(score);
  if (mintAuthorityLive && delegateLive) grade = "CRITICAL";
  else grade = worstGrade(grade, floorFromSignals(signals));

  return {
    mint: market.mint,
    symbol: market.symbol,
    name: market.name,
    grade,
    score,
    headline: HEADLINES[grade],
    signals,
    swapImpact,
    fdvToMarketCapRatio,
    top10HolderPct: splSecurity.top10HolderPct,
    tradeUsd,
    market,
    spl: splSecurity,
    observedAt: market.observedAt,
  };
}
