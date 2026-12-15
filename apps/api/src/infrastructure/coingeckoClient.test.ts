import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CoinGeckoClient } from "@/infrastructure/coingeckoClient";
import { LIVE_FEATURED_TOKENS } from "@/domain/liveFeaturedTokens";
import { NotFoundError, UpstreamRateLimitError, UpstreamServiceError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";

const MINT = "G72CRPLL7182k1gW4upcbek91YrdxYcmV8j5hW1qFmUP";
const OTHER_MINT = "Hu25TGnrKfGEtpwDqZdZp75cHyPDpwDrYahoqyTCZLWg";
const KEY = "test-key-value";

const COIN = {
  id: "aurum-receipt",
  symbol: "aurum",
  name: "Aurum Receipt",
  market_data: {
    current_price: { usd: 1.004 },
    market_cap: { usd: 8_300_000 },
    fully_diluted_valuation: { usd: 83_000_000 },
    total_volume: { usd: 4_100 },
    price_change_percentage_24h: -0.6,
  },
};

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function headerOf(init: RequestInit | undefined, name: string): string | null {
  return new Headers(init?.headers).get(name);
}

function firstCall(fetchMock: FetchMock): { url: URL; init: RequestInit | undefined } {
  const call = fetchMock.mock.calls[0];
  if (call === undefined) throw new Error("fetch was never called");
  return { url: new URL(String(call[0])), init: call[1] };
}

function client(tier: "demo" | "pro"): CoinGeckoClient {
  return new CoinGeckoClient({ apiKey: KEY, tier, logger: createLogger("error") });
}

function publicClient(): CoinGeckoClient {
  return new CoinGeckoClient({
    apiKey: null,
    tier: "public",
    logger: createLogger("error"),
    retryBaseDelayMs: 1,
  });
}

describe("CoinGeckoClient", () => {
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("queries the demo host with the demo key header and maps the contract payload", async () => {
    fetchMock.mockResolvedValue(jsonResponse(COIN));

    const market = await client("demo").fetchTokenMarket(MINT);

    const { url, init } = firstCall(fetchMock);
    expect(url.origin).toBe("https://api.coingecko.com");
    expect(url.pathname).toBe(`/api/v3/coins/solana/contract/${MINT}`);
    expect(headerOf(init, "x-cg-demo-api-key")).toBe(KEY);
    expect(headerOf(init, "x-cg-pro-api-key")).toBeNull();

    expect(market.mint).toBe(MINT);
    expect(market.symbol).toBe("AURUM");
    expect(market.name).toBe("Aurum Receipt");
    expect(market.priceUsd).toBe(1.004);
    expect(market.marketCapUsd).toBe(8_300_000);
    expect(market.fullyDilutedValuationUsd).toBe(83_000_000);
    expect(market.volume24hUsd).toBe(4_100);
    expect(market.liquidityUsd).toBe(1_640);
    expect(market.priceChange24hPct).toBe(-0.6);
  });

  it("switches to the pro host and the pro key header for the pro tier", async () => {
    fetchMock.mockResolvedValue(jsonResponse(COIN));

    await client("pro").fetchTokenMarket(MINT);

    const { url, init } = firstCall(fetchMock);
    expect(url.origin).toBe("https://pro-api.coingecko.com");
    expect(url.pathname).toBe(`/api/v3/coins/solana/contract/${MINT}`);
    expect(headerOf(init, "x-cg-pro-api-key")).toBe(KEY);
    expect(headerOf(init, "x-cg-demo-api-key")).toBeNull();
  });

  it("retries HTTP 429 with backoff and resolves once CoinGecko recovers", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ status: { error_code: 429 } }, 429))
      .mockResolvedValueOnce(jsonResponse({ status: { error_code: 429 } }, 429))
      .mockResolvedValueOnce(jsonResponse(COIN));

    const started = Date.now();
    const market = await client("demo").fetchTokenMarket(MINT);
    const elapsedMs = Date.now() - started;

    expect(market.symbol).toBe("AURUM");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // 250 ms then 500 ms: the second wait must be the longer one, so the total is at least 700 ms.
    expect(elapsedMs).toBeGreaterThanOrEqual(700);
  });

  it("raises UpstreamRateLimitError (429) when every attempt is rate limited", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ status: { error_code: 429 } }, 429));

    const failure = client("demo").fetchTokenMarket(MINT);

    await expect(failure).rejects.toBeInstanceOf(UpstreamRateLimitError);
    await expect(failure).rejects.toMatchObject({ status: 429, code: "upstream_rate_limited" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("maps an HTTP 404 to NotFoundError without retrying", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "coin not found" }, 404));

    await expect(client("demo").fetchTokenMarket(MINT)).rejects.toBeInstanceOf(NotFoundError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("serves repeat lookups for one mint from the TTL cache", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(COIN));
    const cached = client("demo");

    const first = await cached.fetchTokenMarket(MINT);
    const second = await cached.fetchTokenMarket(MINT);
    await cached.fetchTokenMarket(OTHER_MINT);

    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("lists the featured mints from /coins/markets rows, which carry no contract address", async () => {
    const [first, second] = LIVE_FEATURED_TOKENS;
    if (first === undefined || second === undefined) throw new Error("featured list is empty");
    fetchMock.mockResolvedValue(
      jsonResponse([
        { id: first.coingeckoId, symbol: "aaa", name: "Alpha", market_cap_rank: 4 },
        { id: second.coingeckoId, symbol: "bbb", name: "Beta", market_cap_rank: null },
        { id: "not-featured", symbol: "ccc", name: "Gamma", market_cap_rank: 1 },
      ]),
    );

    const tokens = await client("demo").listFeaturedTokens();

    const { url } = firstCall(fetchMock);
    expect(url.pathname).toBe("/api/v3/coins/markets");
    expect(url.searchParams.get("vs_currency")).toBe("usd");
    expect(url.searchParams.get("ids")).toContain(first.coingeckoId);
    expect(tokens).toEqual([
      {
        mint: first.mint,
        symbol: "AAA",
        name: "Alpha",
        archetype: null,
        tagline: "CoinGecko market cap rank #4.",
      },
      {
        mint: second.mint,
        symbol: "BBB",
        name: "Beta",
        archetype: null,
        tagline: "Listed on CoinGecko; no market cap rank published.",
      },
    ]);
  });

  it("serves the featured list from its cache and rejects a non-list payload", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ status: { error_code: 1 } }));
    await expect(client("demo").listFeaturedTokens()).rejects.toBeInstanceOf(UpstreamServiceError);

    fetchMock.mockImplementation(async () => jsonResponse([]));
    const cached = client("demo");
    await cached.listFeaturedTokens();
    await cached.listFeaturedTokens();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("runs keyless on the public host: no key header, even if a key was passed in", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(COIN));

    await new CoinGeckoClient({
      apiKey: KEY,
      tier: "public",
      logger: createLogger("error"),
    }).fetchTokenMarket(MINT);
    await publicClient().fetchTokenMarket(OTHER_MINT);

    for (const call of fetchMock.mock.calls) {
      const init = call[1];
      expect(new URL(String(call[0])).origin).toBe("https://api.coingecko.com");
      expect(headerOf(init, "x-cg-demo-api-key")).toBeNull();
      expect(headerOf(init, "x-cg-pro-api-key")).toBeNull();
      expect(headerOf(init, "accept")).toBe("application/json");
    }
  });

  it("asks only for the market fields, not tickers, community or developer data", async () => {
    fetchMock.mockResolvedValue(jsonResponse(COIN));

    await publicClient().fetchTokenMarket(MINT);

    const { url } = firstCall(fetchMock);
    expect(url.searchParams.get("tickers")).toBe("false");
    expect(url.searchParams.get("community_data")).toBe("false");
    expect(url.searchParams.get("developer_data")).toBe("false");
    expect(url.searchParams.get("localization")).toBe("false");
  });

  it("turns a network failure into a 502 upstream error instead of an unhandled throw", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    const failure = publicClient().fetchTokenMarket(MINT);

    await expect(failure).rejects.toBeInstanceOf(UpstreamServiceError);
    await expect(failure).rejects.toMatchObject({ status: 502, code: "upstream_unavailable" });
  });

  it("waits for the server's Retry-After instead of its own backoff", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response("{}", { status: 429, headers: { "retry-after": "0.05" } }),
      )
      .mockResolvedValueOnce(jsonResponse(COIN));

    const started = Date.now();
    await new CoinGeckoClient({
      apiKey: null,
      tier: "public",
      logger: createLogger("error"),
      retryBaseDelayMs: 5_000,
    }).fetchTokenMarket(MINT);

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
