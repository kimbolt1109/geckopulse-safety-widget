import { useCallback, useEffect, useMemo, useState } from "react";
import type { PresetTokenSummary, TailRiskReport } from "@geckopulse/core";

import { config } from "@/config";

export const MIN_TRADE_USD = 100;
export const MAX_TRADE_USD = 50_000;
export const DEFAULT_TRADE_USD = 1_000;
export const TRADE_PRESETS_USD: readonly number[] = [100, 1_000, 10_000, 50_000];

/** Recalculate only after the slider settles, so one gesture is one request. */
const DEBOUNCE_MS = 220;

export type LoadStatus = "loading" | "ready" | "error";
export type AuditStatus = "idle" | LoadStatus;

export interface TokenAuditResult {
  tokens: PresetTokenSummary[];
  tokensStatus: LoadStatus;
  tokensError: string | null;
  selectedMint: string | null;
  report: TailRiskReport | null;
  auditStatus: AuditStatus;
  error: string | null;
  tradeUsd: number;
  blinkUrl: string | null;
  selectToken(mint: string): void;
  setTradeUsd(usd: number): void;
  reload(): void;
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function errorMessageOf(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const error = (payload as Record<string, unknown>).error;
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === "string") return message;
  }
  return null;
}

async function readJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const message = errorMessageOf((await response.json()) as unknown);
      if (message !== null) detail = message;
    } catch {
      // Keep the status line when the error body is not JSON.
    }
    throw new Error(`${label}: ${detail}`);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new Error(`${label}: the response was not valid JSON`);
  }
}

function readTokens(payload: unknown): PresetTokenSummary[] {
  const raw =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>).tokens
      : undefined;
  if (!Array.isArray(raw)) throw new Error("featured tokens: the payload had no tokens array");

  const tokens: PresetTokenSummary[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const { mint, symbol, name, archetype, tagline } = record;
    if (typeof mint !== "string" || typeof symbol !== "string" || typeof name !== "string") {
      continue;
    }
    tokens.push({
      mint,
      symbol,
      name,
      archetype:
        archetype === "LIQUID" ||
        archetype === "LONG_TAIL" ||
        archetype === "UNLOCK_OVERHANG" ||
        archetype === "DANGEROUS_TOKEN_2022"
          ? archetype
          : null,
      tagline: typeof tagline === "string" ? tagline : "",
    });
  }
  return tokens;
}

function clampTradeUsd(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TRADE_USD;
  return Math.min(MAX_TRADE_USD, Math.max(MIN_TRADE_USD, Math.round(value)));
}

/**
 * Loads the featured tokens once, then re-audits the selected mint whenever
 * the mint or the debounced trade size changes. Each request aborts on unmount
 * or on a newer one, so a stale answer can never win.
 */
export function useTokenAudit(): TokenAuditResult {
  const [tokens, setTokens] = useState<PresetTokenSummary[]>([]);
  const [tokensStatus, setTokensStatus] = useState<LoadStatus>("loading");
  const [tokensError, setTokensError] = useState<string | null>(null);

  const [selectedMint, setSelectedMint] = useState<string | null>(null);
  const [report, setReport] = useState<TailRiskReport | null>(null);
  const [auditStatus, setAuditStatus] = useState<AuditStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const [tradeUsd, setTradeUsdState] = useState(DEFAULT_TRADE_USD);
  const [settledTradeUsd, setSettledTradeUsd] = useState(DEFAULT_TRADE_USD);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setTokensStatus("loading");
    setTokensError(null);

    const load = async (): Promise<void> => {
      const response = await fetch(`${config.apiBaseUrl}/api/v1/tokens`, {
        signal: controller.signal,
      });
      const list = readTokens(await readJson(response, "featured tokens"));
      setTokens(list);
      setTokensStatus("ready");
      setSelectedMint((current) => current ?? list[0]?.mint ?? null);
    };

    load().catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setTokensStatus("error");
      setTokensError(describe(cause));
    });

    return () => {
      controller.abort();
    };
  }, [reloadKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSettledTradeUsd(tradeUsd);
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [tradeUsd]);

  useEffect(() => {
    if (selectedMint === null) return;
    const controller = new AbortController();
    setAuditStatus("loading");
    setError(null);

    const load = async (): Promise<void> => {
      const response = await fetch(
        `${config.apiBaseUrl}/api/v1/safety/${selectedMint}?tradeUsd=${settledTradeUsd}`,
        { signal: controller.signal },
      );
      const payload = await readJson(response, "audit");
      setReport(payload as TailRiskReport);
      setAuditStatus("ready");
    };

    load().catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setAuditStatus("error");
      setError(describe(cause));
    });

    return () => {
      controller.abort();
    };
  }, [selectedMint, settledTradeUsd, reloadKey]);

  const selectToken = useCallback((mint: string) => {
    setSelectedMint(mint);
  }, []);

  const setTradeUsd = useCallback((value: number) => {
    setTradeUsdState(clampTradeUsd(value));
  }, []);

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const blinkUrl = useMemo(() => {
    if (report === null) return null;
    const size = Math.round(report.tradeUsd);
    return `${config.apiBaseUrl}/api/actions/safety-check/${report.mint}?tradeUsd=${size}`;
  }, [report]);

  return {
    tokens,
    tokensStatus,
    tokensError,
    selectedMint,
    report,
    auditStatus,
    error,
    tradeUsd,
    blinkUrl,
    selectToken,
    setTradeUsd,
    reload,
  };
}
