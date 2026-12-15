import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PresetTokenSummary,
  RiskSignal,
  SafetyGrade,
  SplMintSecurity,
  TailRiskReport,
  TokenMarketSnapshot,
} from "@geckopulse/core";

import { TokenAuditPanel } from "@/features/token-audit/TokenAuditPanel";

const GRID: PresetTokenSummary = {
  mint: "Hu25TGnrKfGEtpwDqZdZp75cHyPDpwDrYahoqyTCZLWg",
  symbol: "GRID",
  name: "Gridmesh",
  archetype: "LONG_TAIL",
  tagline: "Long-tail DePIN mint: real revenue, almost no pool depth.",
};

const AURUM: PresetTokenSummary = {
  mint: "G72CRPLL7182k1gW4upcbek91YrdxYcmV8j5hW1qFmUP",
  symbol: "AURUM",
  name: "Aurum Receipt",
  archetype: "DANGEROUS_TOKEN_2022",
  tagline: "Token-2022: live mint authority, permanent delegate, 9% transfer fee.",
};

const ISSUER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

const GRID_MARKET: TokenMarketSnapshot = {
  mint: GRID.mint,
  symbol: GRID.symbol,
  name: GRID.name,
  priceUsd: 0.0412,
  marketCapUsd: 1_840_000,
  fullyDilutedValuationUsd: 2_420_000,
  volume24hUsd: 11_900,
  liquidityUsd: 24_000,
  priceChange24hPct: -3.4,
  observedAt: "2026-12-01T09:00:00.000Z",
};

const GRID_SPL: SplMintSecurity = {
  mint: GRID.mint,
  tokenProgram: "spl-token",
  decimals: 6,
  supplyRaw: "44660194000000",
  mintAuthority: null,
  freezeAuthority: null,
  permanentDelegate: null,
  transferFeeConfig: null,
  extensions: [],
  top10HolderPct: 46,
  inspectedAt: "2026-12-01T09:00:00.000Z",
};

const AURUM_SPL: SplMintSecurity = {
  mint: AURUM.mint,
  tokenProgram: "token-2022",
  decimals: 6,
  supplyRaw: "8266932270000",
  mintAuthority: ISSUER,
  freezeAuthority: ISSUER,
  permanentDelegate: ISSUER,
  transferFeeConfig: { feeBps: 900, maxFeeRaw: "1000000" },
  extensions: ["transfer-fee", "permanent-delegate"],
  top10HolderPct: 88,
  inspectedAt: "2026-12-01T09:00:00.000Z",
};

interface ReportInput {
  token: PresetTokenSummary;
  tradeUsd: number;
  grade: SafetyGrade;
  score: number;
  market: TokenMarketSnapshot;
  spl: SplMintSecurity;
  fdvRatio: number;
  signals: RiskSignal[];
  top10: number | null;
}

function buildReport(input: ReportInput): TailRiskReport {
  const slippageBps = Math.round(input.tradeUsd / 20);
  return {
    mint: input.token.mint,
    symbol: input.token.symbol,
    name: input.token.name,
    grade: input.grade,
    score: input.score,
    headline:
      input.grade === "CRITICAL"
        ? "Dangerous mint permissions. Do not sign this swap without expert review."
        : "Mixed signals. Size down and read every extension before you sign.",
    signals: input.signals,
    swapImpact: {
      tradeUsd: input.tradeUsd,
      liquidityUsd: input.market.liquidityUsd,
      estimatedSlippageBps: slippageBps,
      tradeToLiquidityPct: Math.round((input.tradeUsd / input.market.liquidityUsd) * 10_000) / 100,
      depth: slippageBps > 500 ? "FRAGILE" : "THIN",
    },
    fdvToMarketCapRatio: input.fdvRatio,
    top10HolderPct: input.top10,
    tradeUsd: input.tradeUsd,
    market: input.market,
    spl: input.spl,
    observedAt: input.market.observedAt,
  };
}

function gridReport(tradeUsd: number): TailRiskReport {
  return buildReport({
    token: GRID,
    tradeUsd,
    grade: "CAUTION",
    score: 57,
    market: GRID_MARKET,
    spl: GRID_SPL,
    fdvRatio: 1.32,
    top10: 46,
    signals: [
      {
        code: "HOLDER_CONCENTRATION_WATCH",
        severity: "CAUTION",
        title: "Concentrated holder base",
        detail: "The ten largest accounts control 46.0% of supply.",
        penalty: 10,
      },
      {
        code: "LIQUIDITY_WATCH",
        severity: "CAUTION",
        title: "Shallow pool depth",
        detail: "About $24,000 of depth is not much for a long-tail mint.",
        penalty: 10,
      },
    ],
  });
}

function aurumReport(tradeUsd: number): TailRiskReport {
  return buildReport({
    token: AURUM,
    tradeUsd,
    grade: "CRITICAL",
    score: 0,
    market: { ...GRID_MARKET, mint: AURUM.mint, symbol: AURUM.symbol, name: AURUM.name },
    spl: AURUM_SPL,
    fdvRatio: 1,
    top10: 88,
    signals: [
      {
        code: "MINT_AUTHORITY_ACTIVE",
        severity: "CRITICAL",
        title: "Mint authority is still live",
        detail: `${ISSUER} can mint unlimited new supply whenever it likes.`,
        penalty: 45,
      },
      {
        code: "PERMANENT_DELEGATE_ACTIVE",
        severity: "CRITICAL",
        title: "Permanent delegate can move your tokens",
        detail: `${ISSUER} can transfer or burn any holder's balance, forever.`,
        penalty: 40,
      },
    ],
  });
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

let requested: string[] = [];

function installFetch(): void {
  requested = [];
  const fakeFetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    requested.push(url.toString());

    if (url.pathname === "/api/v1/tokens") {
      return jsonResponse({ tokens: [GRID, AURUM], attribution: "Data by CoinGecko" });
    }
    const mint = url.pathname.split("/").pop() ?? "";
    const tradeUsd = Number(url.searchParams.get("tradeUsd") ?? "1000");
    return jsonResponse(mint === AURUM.mint ? aurumReport(tradeUsd) : gridReport(tradeUsd));
  };

  vi.stubGlobal("fetch", fakeFetch);
}

describe("TokenAuditPanel", () => {
  beforeEach(() => {
    installFetch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the graded verdict and the visible CoinGecko attribution", async () => {
    render(<TokenAuditPanel />);

    const grade = await screen.findByTestId("grade");
    expect(grade).toHaveTextContent("CAUTION");
    expect(grade).toHaveClass("grade--caution");

    expect(await screen.findByTestId("slippage")).toHaveTextContent("0.50%");
    expect(screen.getByTestId("fdv-ratio")).toHaveTextContent("1.32x");
    expect(screen.getByTestId("top10")).toHaveTextContent("46.0%");

    const badge = screen.getByRole("link", { name: /data by coingecko/i });
    expect(badge).toHaveAttribute("href", "https://www.coingecko.com");
    expect(badge).toBeVisible();
  });

  it("shows Token-2022 warning badges for a dangerous mint", async () => {
    const user = userEvent.setup();
    render(<TokenAuditPanel />);
    await screen.findByTestId("grade");

    await user.click(screen.getByRole("button", { name: /AURUM/ }));

    await waitFor(() => {
      expect(screen.getByTestId("grade")).toHaveTextContent("CRITICAL");
    });
    expect(screen.getByText("Token-2022")).toBeVisible();
    expect(screen.getByText(/mint authority live/i)).toBeVisible();
    expect(screen.getByText(/freeze authority live/i)).toBeVisible();
    expect(screen.getByText(/permanent delegate live/i)).toBeVisible();
    expect(screen.getByText(/transfer fee live/i)).toHaveTextContent("9.00%");
  });

  it("recalculates slippage when the trade size changes", async () => {
    const user = userEvent.setup();
    render(<TokenAuditPanel />);
    expect(await screen.findByTestId("slippage")).toHaveTextContent("0.50%");

    await user.click(screen.getByRole("button", { name: "$50,000" }));

    await waitFor(() => {
      expect(screen.getByTestId("slippage")).toHaveTextContent("25.00%");
    });
    expect(requested.some((url) => url.includes("tradeUsd=50000"))).toBe(true);
  });

  it("exposes the Blink URL and copies it on request", async () => {
    // user-event installs its own clipboard shim, so spy on it afterwards.
    const user = userEvent.setup();
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(<TokenAuditPanel />);
    await screen.findByTestId("grade");

    const field = screen.getByLabelText("Solana Actions URL");
    expect((field as HTMLInputElement).value).toContain("/api/actions/safety-check/");

    await user.click(screen.getByRole("button", { name: /copy blink url/i }));

    expect(await screen.findByText("Copied to clipboard.")).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("tradeUsd=1000"));
  });

  it("audits a mint pasted into the address field", async () => {
    const user = userEvent.setup();
    render(<TokenAuditPanel />);
    await screen.findByTestId("grade");

    await user.type(screen.getByLabelText("Mint address"), AURUM.mint);
    await user.click(screen.getByRole("button", { name: /audit mint/i }));

    await waitFor(() => {
      expect(screen.getByTestId("grade")).toHaveTextContent("CRITICAL");
    });
    expect(requested.some((url) => url.includes(AURUM.mint))).toBe(true);
  });
});
