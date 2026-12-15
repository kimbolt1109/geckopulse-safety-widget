import { describe, expect, it } from "vitest";

import type { SplMintSecurity, TokenMarketSnapshot } from "./models";
import { assessTokenRisk, validateSolanaMint } from "./riskScorer";

const THIN_MINT = "Hu25TGnrKfGEtpwDqZdZp75cHyPDpwDrYahoqyTCZLWg";
const OVERHANG_MINT = "4NgPqFWUTXQk8szL11iVCHuUY3zuusGkpkq1Tg4DQ3hs";

function buildMarket(overrides: Partial<TokenMarketSnapshot> = {}): TokenMarketSnapshot {
  return {
    mint: THIN_MINT,
    symbol: "GRID",
    name: "Gridmesh",
    priceUsd: 0.0412,
    marketCapUsd: 1_800_000,
    fullyDilutedValuationUsd: 2_100_000,
    volume24hUsd: 9_000,
    liquidityUsd: 20_000,
    priceChange24hPct: -3.4,
    observedAt: "2026-12-01T09:00:00.000Z",
    ...overrides,
  };
}

function buildSecurity(overrides: Partial<SplMintSecurity> = {}): SplMintSecurity {
  return {
    mint: THIN_MINT,
    tokenProgram: "spl-token",
    decimals: 6,
    supplyRaw: "1000000000000000",
    mintAuthority: null,
    freezeAuthority: null,
    permanentDelegate: null,
    transferFeeConfig: null,
    extensions: [],
    top10HolderPct: 45,
    inspectedAt: "2026-12-01T09:00:00.000Z",
    ...overrides,
  };
}

describe("assessTokenRisk", () => {
  it("forces CRITICAL when mint authority and permanent delegate are both live", () => {
    const report = assessTokenRisk(
      buildMarket({
        mint: OVERHANG_MINT,
        marketCapUsd: 900_000_000,
        fullyDilutedValuationUsd: 950_000_000,
        liquidityUsd: 40_000_000,
        volume24hUsd: 60_000_000,
      }),
      buildSecurity({
        mint: OVERHANG_MINT,
        tokenProgram: "token-2022",
        mintAuthority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
        permanentDelegate: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
        top10HolderPct: 8,
      }),
      1_000,
    );

    expect(report.grade).toBe("CRITICAL");
    expect(report.score).toBeLessThanOrEqual(20);
    expect(report.signals.map((signal) => signal.code)).toEqual(
      expect.arrayContaining(["MINT_AUTHORITY_ACTIVE", "PERMANENT_DELEGATE_ACTIVE"]),
    );
  });

  it("degrades slippage and score monotonically as the trade size grows on a thin mint", () => {
    const market = buildMarket();
    const security = buildSecurity();
    const tradeSizes = [100, 500, 2_000, 10_000, 50_000];
    const reports = tradeSizes.map((tradeUsd) => assessTokenRisk(market, security, tradeUsd));

    for (let index = 1; index < reports.length; index += 1) {
      const previous = reports[index - 1];
      const current = reports[index];
      if (previous === undefined || current === undefined) throw new Error("missing report");

      expect(current.swapImpact.estimatedSlippageBps).toBeGreaterThan(
        previous.swapImpact.estimatedSlippageBps,
      );
      expect(current.swapImpact.tradeToLiquidityPct).toBeGreaterThan(
        previous.swapImpact.tradeToLiquidityPct,
      );
      expect(current.score).toBeLessThan(previous.score);
      expect(current.signals.length).toBeGreaterThanOrEqual(previous.signals.length);
    }

    const smallest = reports[0];
    const largest = reports[reports.length - 1];
    if (smallest === undefined || largest === undefined) throw new Error("missing edge reports");

    expect(smallest.grade).toBe("CAUTION");
    expect(largest.grade).toBe("HIGH_RISK");
    expect(largest.swapImpact.tradeToLiquidityPct).toBeGreaterThan(
      smallest.swapImpact.tradeToLiquidityPct,
    );
  });

  it("emits an explicit unlock-overhang warning above 10x fully diluted valuation", () => {
    const healthy = assessTokenRisk(
      buildMarket({
        marketCapUsd: 400_000_000,
        fullyDilutedValuationUsd: 410_000_000,
        liquidityUsd: 30_000_000,
        volume24hUsd: 9_000_000,
      }),
      buildSecurity({ top10HolderPct: 12 }),
      1_000,
    );
    const overhang = assessTokenRisk(
      buildMarket({
        marketCapUsd: 400_000_000,
        fullyDilutedValuationUsd: 4_400_000_000,
        liquidityUsd: 30_000_000,
        volume24hUsd: 9_000_000,
      }),
      buildSecurity({ top10HolderPct: 12 }),
      1_000,
    );

    const signal = overhang.signals.find((entry) => entry.code === "FDV_OVERHANG");
    expect(signal).toBeDefined();
    expect(signal?.severity).toBe("WARNING");
    expect(signal?.penalty).toBeGreaterThan(0);
    expect(overhang.fdvToMarketCapRatio).toBeGreaterThan(10);
    expect(overhang.score).toBeLessThan(healthy.score);
    expect(healthy.grade).toBe("SAFE");
    expect(overhang.grade).toBe("CAUTION");
  });

  it("flags Token-2022 transfer fees and a permanent delegate as explicit signals", () => {
    const report = assessTokenRisk(
      buildMarket({ liquidityUsd: 4_000_000, volume24hUsd: 300_000, marketCapUsd: 8_000_000 }),
      buildSecurity({
        tokenProgram: "token-2022",
        permanentDelegate: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
        transferFeeConfig: { feeBps: 900, maxFeeRaw: "1000000" },
        extensions: ["transfer-fee", "permanent-delegate"],
        top10HolderPct: 60,
      }),
      1_000,
    );

    const codes = report.signals.map((signal) => signal.code);
    expect(codes).toEqual(
      expect.arrayContaining(["PERMANENT_DELEGATE_ACTIVE", "TRANSFER_FEE_ACTIVE"]),
    );
    expect(report.spl.tokenProgram).toBe("token-2022");
    expect(report.grade).toBe("CRITICAL");
    expect(report.score).toBeLessThan(25);
  });
});

describe("assessTokenRisk with unpublished market data", () => {
  it("treats a market cap of 0 as unknown, not as no overhang and not as dead turnover", () => {
    const report = assessTokenRisk(
      buildMarket({ marketCapUsd: 0, fullyDilutedValuationUsd: 194_884, volume24hUsd: 108 }),
      buildSecurity(),
      1_000,
    );

    const codes = report.signals.map((signal) => signal.code);
    expect(report.fdvToMarketCapRatio).toBeNull();
    expect(codes).toContain("FDV_DATA_UNAVAILABLE");
    expect(codes).not.toContain("TURNOVER_ILLIQUID");
  });

  it("treats a null FDV as unknown and scores it below the same token with a published FDV", () => {
    const known = assessTokenRisk(buildMarket(), buildSecurity(), 1_000);
    const unknown = assessTokenRisk(
      buildMarket({ fullyDilutedValuationUsd: null }),
      buildSecurity(),
      1_000,
    );

    expect(known.fdvToMarketCapRatio).not.toBeNull();
    expect(unknown.fdvToMarketCapRatio).toBeNull();
    expect(unknown.signals.map((signal) => signal.code)).toContain("FDV_DATA_UNAVAILABLE");
    expect(unknown.score).toBeLessThan(known.score);
  });

  it("scores a mint with no published pool depth as having none, with its own signal", () => {
    const report = assessTokenRisk(
      buildMarket({ liquidityUsd: 0, liquiditySource: "unavailable" }),
      buildSecurity(),
      1_000,
    );

    const signal = report.signals.find((entry) => entry.code === "LIQUIDITY_UNAVAILABLE");
    expect(signal?.severity).toBe("WARNING");
    expect(report.signals.map((entry) => entry.code)).not.toContain("LIQUIDITY_THIN");
    expect(report.grade).not.toBe("SAFE");
  });
});

describe("validateSolanaMint", () => {
  it("accepts base58 addresses that decode to 32 bytes", () => {
    expect(validateSolanaMint(THIN_MINT)).toBe(true);
    expect(validateSolanaMint("11111111111111111111111111111111")).toBe(true);
  });

  it("rejects a short, misalphabetised, or over-long mint", () => {
    expect(validateSolanaMint("")).toBe(false);
    expect(validateSolanaMint("not-a-mint")).toBe(false);
    expect(validateSolanaMint("0OIl11111111111111111111111111111111")).toBe(false);
    expect(validateSolanaMint("1111111111111111111111111111111")).toBe(false);
    expect(validateSolanaMint(`${THIN_MINT}1`)).toBe(false);
  });

  it("rejects market data that does not describe the audited mint", () => {
    expect(() => assessTokenRisk(buildMarket({ mint: "nope" }), buildSecurity(), 1_000)).toThrow(
      RangeError,
    );
  });

  it("rejects a non-positive trade size", () => {
    expect(() => assessTokenRisk(buildMarket(), buildSecurity(), 0)).toThrow(RangeError);
  });
});
