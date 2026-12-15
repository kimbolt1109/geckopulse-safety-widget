import { describe, expect, it } from "vitest";

import { loadConfig } from "@/config";
import { ConfigError } from "@/lib/errors";

describe("loadConfig", () => {
  it("throws ConfigError when a keyed tier is chosen in live mode without a key", () => {
    const env = { APP_DATA_MODE: "live", APP_COINGECKO_API_TIER: "demo" };

    expect(() => loadConfig(env)).toThrow(ConfigError);
    expect(() => loadConfig(env)).toThrow(/APP_COINGECKO_API_KEY/);
    expect(() => loadConfig({ ...env, APP_COINGECKO_API_TIER: "pro" })).toThrow(ConfigError);
  });

  it("throws ConfigError when a keyed tier has only a blank key", () => {
    expect(() =>
      loadConfig({
        APP_DATA_MODE: "live",
        APP_COINGECKO_API_TIER: "demo",
        APP_COINGECKO_API_KEY: "   ",
      }),
    ).toThrow(ConfigError);
  });

  it("runs live mode keyless on the public tier when no key and no tier are set", () => {
    const config = loadConfig({ APP_DATA_MODE: "live" });

    expect(config.dataMode).toBe("live");
    expect(config.coingeckoApiTier).toBe("public");
    expect(config.coingeckoApiKey).toBeNull();
  });

  it("defaults to the demo tier when a key is supplied without a tier", () => {
    const config = loadConfig({ APP_DATA_MODE: "live", APP_COINGECKO_API_KEY: "test-key-value" });

    expect(config.coingeckoApiTier).toBe("demo");
    expect(config.coingeckoApiKey).toBe("test-key-value");
  });

  it("loads fixture mode safely without an API key", () => {
    const config = loadConfig({});

    expect(config.dataMode).toBe("fixture");
    expect(config.coingeckoApiKey).toBeNull();
    expect(config.port).toBe(3001);
    expect(config.logLevel).toBe("info");
    expect(config.coingeckoApiTier).toBe("public");
    expect(config.solanaRpcUrl).toBe("https://api.devnet.solana.com");
    expect(config.solanaCluster).toBe("devnet");
    expect(config.publicBaseUrl).toBeNull();
  });

  it("reads the cluster and normalises the public base URL to an origin", () => {
    const config = loadConfig({
      APP_SOLANA_CLUSTER: "mainnet-beta",
      APP_PUBLIC_BASE_URL: "https://blink.example.com/ignored/path/",
    });

    expect(config.solanaCluster).toBe("mainnet-beta");
    expect(config.publicBaseUrl).toBe("https://blink.example.com");
    expect(() => loadConfig({ APP_SOLANA_CLUSTER: "localnet" })).toThrow(/APP_SOLANA_CLUSTER/);
    expect(() => loadConfig({ APP_PUBLIC_BASE_URL: "ftp://x.test" })).toThrow(
      /APP_PUBLIC_BASE_URL/,
    );
    expect(() => loadConfig({ APP_PUBLIC_BASE_URL: "not-a-url" })).toThrow(/APP_PUBLIC_BASE_URL/);
  });

  it("accepts a Pro key in live mode", () => {
    const config = loadConfig({
      APP_DATA_MODE: "live",
      APP_COINGECKO_API_KEY: "test-key-value",
      APP_COINGECKO_API_TIER: "pro",
      APP_PORT: "0",
      APP_LOG_LEVEL: "debug",
      APP_SOLANA_RPC_URL: "https://api.mainnet-beta.solana.com",
    });

    expect(config.dataMode).toBe("live");
    expect(config.coingeckoApiTier).toBe("pro");
    expect(config.coingeckoApiKey).toBe("test-key-value");
    expect(config.port).toBe(0);
    expect(config.logLevel).toBe("debug");
    expect(config.solanaRpcUrl).toBe("https://api.mainnet-beta.solana.com");
  });

  it("rejects an out-of-range port, an unknown mode, tier, or log level", () => {
    expect(() => loadConfig({ APP_PORT: "70000" })).toThrow(ConfigError);
    expect(() => loadConfig({ APP_PORT: "not-a-port" })).toThrow(/APP_PORT/);
    expect(() => loadConfig({ APP_DATA_MODE: "sample" })).toThrow(/APP_DATA_MODE/);
    expect(() => loadConfig({ APP_COINGECKO_API_TIER: "free" })).toThrow(/APP_COINGECKO_API_TIER/);
    expect(loadConfig({ APP_COINGECKO_API_TIER: "public" }).coingeckoApiTier).toBe("public");
    expect(() => loadConfig({ APP_LOG_LEVEL: "verbose" })).toThrow(/APP_LOG_LEVEL/);
    expect(() => loadConfig({ APP_SOLANA_RPC_URL: "not-a-url" })).toThrow(/APP_SOLANA_RPC_URL/);
  });

  it("never includes the API key in a thrown config error message", () => {
    let caught: unknown;
    try {
      loadConfig({
        APP_DATA_MODE: "live",
        APP_COINGECKO_API_KEY: "super-secret-key",
        APP_PORT: "70000",
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConfigError);
    expect(String(caught)).not.toContain("super-secret-key");
  });
});
