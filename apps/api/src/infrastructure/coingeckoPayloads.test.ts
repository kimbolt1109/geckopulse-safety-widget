import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseCoinGeckoCoin, parseCoinGeckoMarketRows } from "@/infrastructure/coingeckoPayloads";
import { parseGeckoTerminalToken } from "@/infrastructure/geckoTerminalClient";

function findRepoRoot(start = process.cwd()): string {
  let current = start;
  for (let depth = 0; depth < 6; depth += 1) {
    if (statSync(path.join(current, "pnpm-workspace.yaml"), { throwIfNoEntry: false })) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`could not find pnpm-workspace.yaml above ${start}`);
}

function readLiveFixture(name: string): unknown {
  const file = path.join(findRepoRoot(), "tests", "fixtures", "live", name);
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

// Recorded keyless from the live APIs on 2026-12-05 (see manifest.json);
// re-verified against the public hosts on 2026-12-09 with no shape change.
describe("recorded live payloads", () => {
  it("parses the BONK contract payload into a market snapshot", () => {
    const coin = parseCoinGeckoCoin(readLiveFixture("cg-contract-bonk.json"));

    expect(coin).not.toBeNull();
    expect(coin?.id).toBe("bonk");
    expect(coin?.symbol).toBe("bonk");
    expect(coin?.name).toBe("Bonk");
    expect(coin?.priceUsd).toBeGreaterThan(0);
    expect(coin?.marketCapUsd).toBe(146_383_395);
    expect(coin?.fullyDilutedValuationUsd).toBe(146_383_395);
    expect(coin?.volume24hUsd).toBe(39_962_399);
    expect(coin?.priceChange24hPct).toBeCloseTo(-17.96387);
  });

  it("parses the featured /coins/markets rows, including a null market cap rank", () => {
    const rows = parseCoinGeckoMarketRows(readLiveFixture("cg-markets-by-ids.json"));

    expect(rows?.map((row) => row.id)).toEqual([
      "usd-coin",
      "paypal-usd",
      "jupiter-exchange-solana",
      "bonk",
      "msol",
    ]);
    expect(rows?.find((row) => row.id === "bonk")?.marketCapRank).toBe(170);
    expect(rows?.find((row) => row.id === "msol")?.marketCapRank).toBeNull();
  });

  it("parses the GeckoTerminal BONK token document with string figures", () => {
    const token = parseGeckoTerminalToken(readLiveFixture("gt-token-bonk.json"));

    expect(token?.symbol).toBe("Bonk");
    expect(token?.priceUsd).toBeGreaterThan(0);
    expect(token?.poolReservesUsd).toBeGreaterThan(0);
    expect(token?.volume24hUsd).toBeGreaterThan(0);
  });
});
