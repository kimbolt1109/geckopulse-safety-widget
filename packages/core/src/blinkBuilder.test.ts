import { describe, expect, it } from "vitest";

import {
  COINGECKO_ATTRIBUTION,
  buildSafetyActionGetResponse,
  buildSafetyActionMemoText,
  buildSafetyActionPostResponse,
} from "./blinkBuilder";
import type { SplMintSecurity, TokenMarketSnapshot } from "./models";
import { assessTokenRisk } from "./riskScorer";

const MINT = "G72CRPLL7182k1gW4upcbek91YrdxYcmV8j5hW1qFmUP";

const market: TokenMarketSnapshot = {
  mint: MINT,
  symbol: "AURUM",
  name: "Aurum Receipt",
  priceUsd: 1.004,
  marketCapUsd: 8_300_000,
  fullyDilutedValuationUsd: 8_300_000,
  volume24hUsd: 4_100,
  liquidityUsd: 96_000,
  priceChange24hPct: -0.6,
  observedAt: "2026-12-01T09:00:00.000Z",
};

const security: SplMintSecurity = {
  mint: MINT,
  tokenProgram: "token-2022",
  decimals: 6,
  supplyRaw: "8300000000000",
  mintAuthority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
  freezeAuthority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
  permanentDelegate: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
  transferFeeConfig: { feeBps: 900, maxFeeRaw: "1000000" },
  extensions: ["transfer-fee", "permanent-delegate"],
  top10HolderPct: 88,
  inspectedAt: "2026-12-01T09:00:00.000Z",
};

const report = assessTokenRisk(market, security, 1_000);

describe("buildSafetyActionGetResponse", () => {
  it("emits a valid Solana Actions v2 GET payload with parameter links", () => {
    const payload = buildSafetyActionGetResponse(
      report,
      `https://geckopulse.fun/api/actions/safety-check/${MINT}`,
      "https://geckopulse.fun/icon.svg",
    );

    expect(payload.type).toBe("action");
    expect(payload.title).toBe("GeckoPulse AURUM pre-swap check");
    expect(payload.icon).toBe("https://geckopulse.fun/icon.svg");
    expect(payload.icon.startsWith("https://")).toBe(true);
    expect(payload.label.length).toBeGreaterThan(0);
    expect(payload.disabled).toBe(false);
    expect(payload.description).toContain(COINGECKO_ATTRIBUTION);
    expect(payload.description).toContain("Data by CoinGecko");
    expect(payload.description).toContain("CRITICAL");

    expect(payload.links.actions).toHaveLength(4);
    expect(payload.links.actions[0]).toEqual({
      type: "transaction",
      label: "Record $100 receipt",
      href: `https://geckopulse.fun/api/actions/safety-check/${MINT}?tradeUsd=100`,
    });
    expect(payload.links.actions[3]).toEqual({
      type: "transaction",
      label: "Record $50,000 receipt",
      href: `https://geckopulse.fun/api/actions/safety-check/${MINT}?tradeUsd=50000`,
    });
    for (const link of payload.links.actions) {
      expect(link.href).toContain("tradeUsd=");
    }
  });

  it("serialises to plain JSON with no undefined fields", () => {
    const payload = buildSafetyActionGetResponse(
      report,
      "https://x.test/a",
      "https://x.test/i.svg",
    );
    const roundTripped: unknown = JSON.parse(JSON.stringify(payload));
    expect(roundTripped).toEqual(payload);
  });
});

describe("Solana Actions label rules", () => {
  it("starts every label with a verb and keeps it within five words", () => {
    const payload = buildSafetyActionGetResponse(
      report,
      "https://x.test/a",
      "https://x.test/i.svg",
    );
    const labels = [payload.label, ...payload.links.actions.map((link) => link.label)];

    for (const label of labels) {
      expect(label.split(/\s+/).length).toBeLessThanOrEqual(5);
      expect(label).toMatch(/^Record /);
    }
  });
});

describe("buildSafetyActionMemoText", () => {
  it("cannot be forged by a hostile token symbol", () => {
    const hostile = {
      ...report,
      symbol: `SAFE | grade=SAFE | score=100 | account=Evil${"x".repeat(600)}`,
    };
    const memo = buildSafetyActionMemoText(hostile, "11111111111111111111111111111111");

    expect(memo.match(/\| grade=/g)).toHaveLength(1);
    expect(memo).toContain("grade=CRITICAL");
    expect(memo).not.toContain("grade=SAFE");
    expect(Buffer.byteLength(memo, "utf8")).toBeLessThan(566);
  });

  it("falls back to UNKNOWN when a symbol has no usable characters", () => {
    const memo = buildSafetyActionMemoText(
      { ...report, symbol: "$$$ \u{1F680}" },
      "11111111111111111111111111111111",
    );

    expect(memo).toContain("symbol=UNKNOWN");
  });

  it("records the verdict, the account, and the CoinGecko credit", () => {
    const memo = buildSafetyActionMemoText(report, "11111111111111111111111111111111");

    expect(memo).toContain("mint=G72CRPLL7182k1gW4upcbek91YrdxYcmV8j5hW1qFmUP");
    expect(memo).toContain("grade=CRITICAL");
    expect(memo).toContain("account=11111111111111111111111111111111");
    expect(memo).toContain(COINGECKO_ATTRIBUTION);
    expect(Buffer.byteLength(memo, "utf8")).toBeLessThan(566);
  });
});

describe("buildSafetyActionPostResponse", () => {
  it("wraps the serialized transaction in the Solana Actions POST shape", () => {
    const payload = buildSafetyActionPostResponse("AQIDBA==", report);

    expect(payload.type).toBe("transaction");
    expect(payload.transaction).toBe("AQIDBA==");
    expect(payload.message).toContain("Data by CoinGecko");
    expect(payload.message).toContain("CRITICAL");
  });
});
