import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { Transaction } from "@solana/web3.js";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Express } from "express";

import { createApp } from "@/app";
import { loadConfig } from "@/config";
import { PRESET_TOKENS } from "@/domain/presetMints";
import { FixtureCoinGeckoClient } from "@/infrastructure/fixtureCoingeckoClient";
import { FixtureSolanaInspector } from "@/infrastructure/fixtureSolanaInspector";
import { ConfigError } from "@/lib/errors";
import { MEMO_PROGRAM_ID } from "@/lib/solanaReceipt";

const AURUM = PRESET_TOKENS.find((token) => token.symbol === "AURUM");
const HUSD = PRESET_TOKENS.find((token) => token.symbol === "HUSD");
const GRID = PRESET_TOKENS.find((token) => token.symbol === "GRID");

if (AURUM === undefined || HUSD === undefined || GRID === undefined) {
  throw new Error("preset tokens are missing from the fixture list");
}

const VALID_ACCOUNT = "11111111111111111111111111111111";

function fixtureApp(): Express {
  return createApp(loadConfig({ APP_LOG_LEVEL: "error" }), {
    market: new FixtureCoinGeckoClient(),
    inspector: new FixtureSolanaInspector(),
  });
}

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

function readTree(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      files.push(...readTree(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

interface SafetyPayload {
  attribution?: string;
  grade?: string;
  score?: number;
  mint?: string;
  spl?: { tokenProgram?: string; extensions?: string[] };
  swapImpact?: { estimatedSlippageBps?: number };
}

describe("GET /health", () => {
  it("reports the data mode with the CoinGecko attribution", async () => {
    const response = await request(fixtureApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok",
      mode: "fixture",
      attribution: "Data by CoinGecko",
      attributionUrl: "https://www.coingecko.com",
    });
  });
});

describe("GET /api/v1/tokens", () => {
  it("lists the four contrasting preset markets", async () => {
    const response = await request(fixtureApp()).get("/api/v1/tokens");

    expect(response.status).toBe(200);
    expect(response.body.attribution).toBe("Data by CoinGecko");
    expect(response.body.attributionUrl).toBe("https://www.coingecko.com");
    expect(response.body.tokens).toHaveLength(4);
    expect(response.body.tokens.map((token: { symbol: string }) => token.symbol)).toEqual([
      "HUSD",
      "GRID",
      "NOVA",
      "AURUM",
    ]);
  });
});

describe("GET /api/v1/safety/:mint", () => {
  it("grades a Solana mint and reports SPL/Token-2022 flags", async () => {
    const response = await request(fixtureApp()).get(`/api/v1/safety/${AURUM.mint}?tradeUsd=1000`);

    expect(response.status).toBe(200);
    const body = response.body as SafetyPayload;
    expect(body.attribution).toBe("Data by CoinGecko");
    expect(response.body.attributionUrl).toBe("https://www.coingecko.com");
    expect(body.mint).toBe(AURUM.mint);
    expect(body.grade).toBe("CRITICAL");
    expect(body.score).toBeGreaterThanOrEqual(0);
    expect(body.spl?.tokenProgram).toBe("token-2022");
    expect(body.spl?.extensions).toEqual(
      expect.arrayContaining(["transfer-fee", "permanent-delegate"]),
    );
  });

  it("keeps a deep liquid mint safe and a thin mint risky at the same trade size", async () => {
    const liquid = await request(fixtureApp()).get(`/api/v1/safety/${HUSD.mint}?tradeUsd=1000`);
    const thin = await request(fixtureApp()).get(`/api/v1/safety/${GRID.mint}?tradeUsd=1000`);

    expect(liquid.status).toBe(200);
    expect(liquid.body.grade).toBe("SAFE");
    expect(thin.status).toBe(200);
    expect(thin.body.grade).not.toBe("SAFE");
    expect(thin.body.swapImpact.estimatedSlippageBps).toBeGreaterThan(
      liquid.body.swapImpact.estimatedSlippageBps,
    );
  });

  it("prices a larger trade with more slippage", async () => {
    const small = await request(fixtureApp()).get(`/api/v1/safety/${GRID.mint}?tradeUsd=100`);
    const large = await request(fixtureApp()).get(`/api/v1/safety/${GRID.mint}?tradeUsd=50000`);

    expect(small.body.swapImpact.estimatedSlippageBps).toBeLessThan(
      large.body.swapImpact.estimatedSlippageBps,
    );
    expect(small.body.score).toBeGreaterThan(large.body.score);
  });

  it("returns 422 for a mint that is not base58", async () => {
    const response = await request(fixtureApp()).get("/api/v1/safety/not-a-mint?tradeUsd=1000");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("validation_error");
    expect(String(response.body.error.message)).toContain("base58");
  });

  it("returns 422 for an invalid trade size", async () => {
    const response = await request(fixtureApp()).get(`/api/v1/safety/${HUSD.mint}?tradeUsd=-5`);

    expect(response.status).toBe(422);
    expect(String(response.body.error.message)).toContain("tradeUsd");
  });

  it("returns 404 for a well-formed mint that is not recorded", async () => {
    const response = await request(fixtureApp()).get(
      "/api/v1/safety/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263?tradeUsd=1000",
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("not_found");
  });
});

describe("Solana Actions routes", () => {
  it("serves actions.json so Blink clients can find the action", async () => {
    const response = await request(fixtureApp()).get("/actions.json");

    expect(response.status).toBe(200);
    expect(response.body.rules).toEqual([
      { pathPattern: "/api/actions/safety-check/*", apiPath: "/api/actions/safety-check/*" },
    ]);
  });

  it("answers a GET with Actions CORS headers and the CoinGecko credit", async () => {
    const response = await request(fixtureApp()).get(
      `/api/actions/safety-check/${AURUM.mint}?tradeUsd=1000`,
    );

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("*");
    expect(response.headers["access-control-allow-methods"]).toBe("GET,POST,PUT,OPTIONS");
    expect(String(response.headers["access-control-allow-headers"])).toContain("Content-Type");
    expect(response.headers["x-action-version"]).toBe("2.2");
    expect(response.headers["x-blockchain-ids"]).toBe("solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1");
    expect(response.body.type).toBe("action");
    expect(response.body.description).toContain("Data by CoinGecko");
    expect(response.headers["content-type"]).toContain("application/json");
  });

  it("answers OPTIONS preflight with the action metadata", async () => {
    const response = await request(fixtureApp()).options(`/api/actions/safety-check/${AURUM.mint}`);

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("*");
    expect(response.headers["x-action-version"]).toBe("2.2");
  });

  it("builds a serializable Memo receipt transaction on POST", async () => {
    const response = await request(fixtureApp())
      .post(`/api/actions/safety-check/${AURUM.mint}?tradeUsd=2500`)
      .send({ account: VALID_ACCOUNT })
      .set("content-type", "application/json");

    expect(response.status).toBe(200);
    expect(response.body.type).toBe("transaction");
    expect(response.body.message).toContain("Data by CoinGecko");
    expect(response.body.attribution).toBe("Data by CoinGecko");

    const base64 = String(response.body.transaction);
    const transaction = Transaction.from(Buffer.from(base64, "base64"));
    expect(transaction.instructions).toHaveLength(3);
    expect(transaction.instructions[2]?.programId.toBase58()).toBe(MEMO_PROGRAM_ID);
    expect(transaction.feePayer?.toBase58()).toBe(VALID_ACCOUNT);
    expect(response.body.receipt.memo).toContain("grade=CRITICAL");
  });

  it("returns 422 for POST bodies without a valid account", async () => {
    const missing = await request(fixtureApp())
      .post(`/api/actions/safety-check/${AURUM.mint}`)
      .send({})
      .set("content-type", "application/json");
    const invalid = await request(fixtureApp())
      .post(`/api/actions/safety-check/${AURUM.mint}`)
      .send({ account: "0OIl" })
      .set("content-type", "application/json");

    expect(missing.status).toBe(422);
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe("validation_error");
  });

  it("returns 400, not 500, for a POST body that is not valid JSON", async () => {
    const response = await request(fixtureApp())
      .post(`/api/actions/safety-check/${AURUM.mint}`)
      .set("content-type", "application/json")
      .send('{"account":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("bad_request");
    expect(response.headers["access-control-allow-origin"]).toBe("*");
  });

  it("returns 413 for a POST body over the size limit", async () => {
    const response = await request(fixtureApp())
      .post(`/api/actions/safety-check/${AURUM.mint}`)
      .send({ account: VALID_ACCOUNT, padding: "x".repeat(40_000) })
      .set("content-type", "application/json");

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("bad_request");
  });

  it("puts the Solana Actions ActionError message at the top level of every error", async () => {
    const invalidMint = await request(fixtureApp()).get("/api/actions/safety-check/not-a-mint");
    const unknownRoute = await request(fixtureApp()).get("/nope");

    expect(invalidMint.status).toBe(422);
    expect(typeof invalidMint.body.message).toBe("string");
    expect(invalidMint.body.message).toBe(invalidMint.body.error.message);
    expect(unknownRoute.body.message).toBe(unknownRoute.body.error.message);
  });

  it("returns 404 for an unknown route", async () => {
    const response = await request(fixtureApp()).get("/nope");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("not_found");
  });
});

describe("createApp data modes", () => {
  it("wires the live adapters from config without making a network call", async () => {
    const app = createApp(
      loadConfig({
        APP_LOG_LEVEL: "error",
        APP_DATA_MODE: "live",
        APP_COINGECKO_API_KEY: "test-key-value",
      }),
    );
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.mode).toBe("live");
  });

  it("wires the keyless public live adapters when no CoinGecko key is configured", async () => {
    const app = createApp(loadConfig({ APP_LOG_LEVEL: "error", APP_DATA_MODE: "live" }));
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.mode).toBe("live");
  });

  it("refuses to build the live ports when the CoinGecko key is missing", () => {
    const config = {
      ...loadConfig({ APP_LOG_LEVEL: "error" }),
      dataMode: "live" as const,
      coingeckoApiTier: "demo" as const,
    };

    expect(() => createApp(config)).toThrow(ConfigError);
  });
});

describe("repository compliance", () => {
  const root = findRepoRoot();

  it("commits .env.example and ignores .env", () => {
    const example = readFileSync(path.join(root, ".env.example"), "utf8");
    const ignore = readFileSync(path.join(root, ".gitignore"), "utf8");

    for (const variable of [
      "APP_PORT",
      "APP_LOG_LEVEL",
      "APP_DATA_MODE",
      "APP_COINGECKO_API_KEY",
      "APP_COINGECKO_API_TIER",
      "APP_SOLANA_RPC_URL",
      "VITE_API_BASE_URL",
    ]) {
      expect(example).toContain(variable);
    }
    expect(ignore).toMatch(/^\.env$/m);
  });

  it("loads the root .env in the dev and start scripts", () => {
    const pkg = JSON.parse(
      readFileSync(path.join(root, "apps", "api", "package.json"), "utf8"),
    ) as { scripts?: Record<string, string> };

    expect(pkg.scripts?.dev).toContain("--env-file-if-exists=../../.env");
    expect(pkg.scripts?.start).toBe("node --env-file-if-exists=../../.env dist/index.js");
  });

  it("has no hardcoded CoinGecko key literals in server or core source", () => {
    const files = [
      ...readTree(path.join(root, "apps", "api", "src")),
      ...readTree(path.join(root, "packages", "core", "src")),
    ];
    const keyPattern = /CG-[A-Za-z0-9]{8,}/;

    for (const file of files) {
      expect(keyPattern.test(readFileSync(file, "utf8")), `key-like literal in ${file}`).toBe(
        false,
      );
    }
  });

  it("never exposes the CoinGecko key to the browser bundle", () => {
    const files = readTree(path.join(root, "apps", "web", "src"));

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toContain("APP_COINGECKO");
      expect(source).not.toContain("VITE_COINGECKO");
    }
  });
});
