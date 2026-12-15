import { useId, useState } from "react";
import type { FormEvent } from "react";
import type { RiskSignal, SafetyGrade, TailRiskReport } from "@geckopulse/core";

import { CoinGeckoBadge } from "@/features/attribution/CoinGeckoBadge";

import { MAX_TRADE_USD, MIN_TRADE_USD, TRADE_PRESETS_USD, useTokenAudit } from "./useTokenAudit";

const GRADE_COPY: Record<SafetyGrade, string> = {
  SAFE: "Holds up at this size",
  CAUTION: "Size down",
  HIGH_RISK: "Tail risk is live",
  CRITICAL: "Do not sign",
};

const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const USD_PRECISE = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function formatUsd(value: number): string {
  return USD.format(Math.round(value));
}

function formatPrice(value: number): string {
  return value < 1 ? USD_PRECISE.format(value) : formatUsd(value);
}

function formatPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

function toned(grade: SafetyGrade): string {
  return grade.toLowerCase().replace(/_/g, "-");
}

function meterWidth(value: number, ceiling: number): string {
  const ratio = Math.min(1, Math.max(0, value / ceiling));
  return `${Math.round(ratio * 100)}%`;
}

function SignalRow({ signal }: { signal: RiskSignal }) {
  return (
    <li className={`signal signal--${signal.severity.toLowerCase()}`}>
      <span className="signal-severity">{signal.severity}</span>
      <div className="signal-body">
        <strong>{signal.title}</strong>
        <span>{signal.detail}</span>
      </div>
      <span className="signal-penalty">{signal.penalty === 0 ? "—" : `-${signal.penalty}`}</span>
    </li>
  );
}

function Flag({ label, active }: { label: string; active: boolean }) {
  return (
    <span className={`flag ${active ? "flag--on" : "flag--off"}`}>
      {label} {active ? "live" : "clear"}
    </span>
  );
}

function Verdict({ report }: { report: TailRiskReport }) {
  const transferFee = report.spl.transferFeeConfig;
  const slippagePct = report.swapImpact.estimatedSlippageBps / 100;
  const fdvRatio = report.fdvToMarketCapRatio;
  const fdvUsd = report.market.fullyDilutedValuationUsd;
  const marketCapUsd = report.market.marketCapUsd;
  const priceChange24hPct = report.market.priceChange24hPct;

  return (
    <article className="verdict">
      <header className="verdict-head">
        <span className={`grade grade--${toned(report.grade)}`} data-testid="grade">
          {report.grade}
        </span>
        <div className="verdict-title">
          <h2>
            {report.symbol} <span>{report.name}</span>
          </h2>
          <p>
            {GRADE_COPY[report.grade]} · {report.headline}
          </p>
        </div>
        <div className="score" aria-label={`Composite score ${report.score} of 100`}>
          <strong>{report.score}</strong>
          <span>/100</span>
        </div>
      </header>

      <div className="flags" aria-label="Mint and Token-2022 flags">
        <span className="flag flag--program">
          {report.spl.tokenProgram === "token-2022" ? "Token-2022" : "SPL Token"}
        </span>
        <Flag label="Mint authority" active={report.spl.mintAuthority !== null} />
        <Flag label="Freeze authority" active={report.spl.freezeAuthority !== null} />
        <Flag label="Permanent delegate" active={report.spl.permanentDelegate !== null} />
        <span className={`flag ${transferFee === null ? "flag--off" : "flag--on"}`}>
          Transfer fee{" "}
          {transferFee === null ? "clear" : `live · ${formatPct(transferFee.feeBps / 100, 2)}`}
        </span>
      </div>

      <div className="meters">
        <div className="meter">
          <div className="meter-head">
            <span>Estimated slippage</span>
            <strong data-testid="slippage">{formatPct(slippagePct, 2)}</strong>
          </div>
          <div className="meter-track">
            <div
              className={`meter-fill meter-fill--${toned(report.grade)}`}
              style={{ width: meterWidth(report.swapImpact.estimatedSlippageBps, 5_000) }}
            />
          </div>
          <span className="meter-note">
            {report.swapImpact.estimatedSlippageBps} bps · depth{" "}
            {report.swapImpact.depth.toLowerCase()}
          </span>
        </div>

        <div className="meter">
          <div className="meter-head">
            <span>Trade vs pool depth</span>
            <strong>{formatPct(report.swapImpact.tradeToLiquidityPct)}</strong>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill meter-fill--depth"
              style={{ width: meterWidth(report.swapImpact.tradeToLiquidityPct, 100) }}
            />
          </div>
          <span className="meter-note">
            {formatUsd(report.tradeUsd)} against {formatUsd(report.swapImpact.liquidityUsd)} of
            depth
          </span>
        </div>

        <div className="meter">
          <div className="meter-head">
            <span>FDV / market cap</span>
            <strong data-testid="fdv-ratio">
              {fdvRatio === null ? "unknown" : `${fdvRatio.toFixed(2)}x`}
            </strong>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill meter-fill--overhang"
              style={{ width: meterWidth(fdvRatio ?? 0, 12) }}
            />
          </div>
          <span className="meter-note">
            {fdvUsd === null ? "FDV unknown" : `${formatUsd(fdvUsd)} fully diluted`} vs{" "}
            {marketCapUsd === null ? "market cap unknown" : `${formatUsd(marketCapUsd)} today`}
          </span>
        </div>

        <div className="meter">
          <div className="meter-head">
            <span>Top 10 holders</span>
            <strong data-testid="top10">
              {report.top10HolderPct === null ? "unknown" : formatPct(report.top10HolderPct)}
            </strong>
          </div>
          <div className="meter-track">
            <div
              className="meter-fill meter-fill--holders"
              style={{ width: meterWidth(report.top10HolderPct ?? 0, 100) }}
            />
          </div>
          <span className="meter-note">
            {formatPrice(report.market.priceUsd)} per token · 24 h{" "}
            {priceChange24hPct === null ? "unknown" : formatPct(priceChange24hPct, 2)}
          </span>
        </div>
      </div>

      <section className="signals" aria-label="Risk signals">
        <h3>
          Signals <span>{report.signals.length}</span>
        </h3>
        {report.signals.length === 0 ? (
          <p className="signals-empty">No red flags fired against the recorded market data.</p>
        ) : (
          <ol>
            {report.signals.map((signal) => (
              <SignalRow key={`${signal.code}-${signal.penalty}`} signal={signal} />
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}

export function TokenAuditPanel() {
  const audit = useTokenAudit();
  const tradeInputId = useId();
  const mintInputId = useId();
  const [mintDraft, setMintDraft] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const report = audit.report;
  const busy = audit.auditStatus === "loading";

  const submitMint = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const mint = mintDraft.trim();
    if (mint === "") return;
    audit.selectToken(mint);
    setMintDraft("");
  };

  const copyBlinkUrl = (url: string): void => {
    const clipboard = navigator.clipboard;
    if (clipboard === undefined) {
      setCopyState("failed");
      return;
    }
    clipboard.writeText(url).then(
      () => setCopyState("copied"),
      () => setCopyState("failed"),
    );
  };

  return (
    <section className="console" aria-label="Pre-swap safety console">
      <header className="console-head">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>GeckoPulse Mini</h1>
            <p>Pre-swap tail-risk guard for long-tail Solana mints.</p>
          </div>
        </div>
        <div className="console-meta">
          <span className="chip">Solana Actions v2 · devnet</span>
          <CoinGeckoBadge />
        </div>
      </header>

      <div className="console-grid">
        <aside className="controls">
          <div className="control-block">
            <h2>Market</h2>
            {audit.tokensStatus === "loading" && <p className="hint">Loading featured mints…</p>}
            {audit.tokensStatus === "error" && (
              <p className="hint hint--error">
                {audit.tokensError ?? "Could not load mints."}{" "}
                <button type="button" className="link" onClick={audit.reload}>
                  Retry
                </button>
              </p>
            )}
            <ul className="token-list">
              {audit.tokens.map((token) => (
                <li key={token.mint}>
                  <button
                    type="button"
                    className={`token ${token.mint === audit.selectedMint ? "token--active" : ""}`}
                    onClick={() => audit.selectToken(token.mint)}
                    aria-pressed={token.mint === audit.selectedMint}
                  >
                    <span className="token-symbol">{token.symbol}</span>
                    <span className="token-name">{token.name}</span>
                    <span className="token-tagline">{token.tagline}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <form className="control-block" onSubmit={submitMint}>
            <label className="label" htmlFor={mintInputId}>
              Mint address
            </label>
            <input
              id={mintInputId}
              className="input"
              value={mintDraft}
              onChange={(event) => setMintDraft(event.target.value)}
              placeholder="Paste any SPL or Token-2022 mint"
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" className="button">
              Audit mint
            </button>
          </form>

          <div className="control-block">
            <label className="label" htmlFor={tradeInputId}>
              Trade size
            </label>
            <div className="trade-value">{formatUsd(audit.tradeUsd)}</div>
            <input
              id={tradeInputId}
              className="slider"
              type="range"
              min={MIN_TRADE_USD}
              max={MAX_TRADE_USD}
              step={100}
              value={audit.tradeUsd}
              onChange={(event) => audit.setTradeUsd(Number(event.target.value))}
            />
            <div className="presets">
              {TRADE_PRESETS_USD.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`preset ${audit.tradeUsd === size ? "preset--active" : ""}`}
                  onClick={() => audit.setTradeUsd(size)}
                  aria-pressed={audit.tradeUsd === size}
                >
                  {formatUsd(size)}
                </button>
              ))}
            </div>
            <p className="hint">
              Recalculated after the slider settles, so one gesture is one call.
            </p>
          </div>
        </aside>

        <div className="panel">
          {audit.error !== null && (
            <p className="hint hint--error" role="alert">
              {audit.error}
            </p>
          )}
          {report === null ? (
            <p className="placeholder">
              {busy ? "Auditing the selected mint…" : "Pick a mint to see its tail-risk report."}
            </p>
          ) : (
            <>
              <Verdict report={report} />
              <div className="receipt">
                <div className="receipt-head">
                  <h3>Share this check as a Blink</h3>
                  <span className="hint">
                    {busy ? "Recalculating…" : "Point any Solana Actions client at this URL."}
                  </span>
                </div>
                <div className="receipt-row">
                  <input
                    className="input input--mono"
                    value={audit.blinkUrl ?? ""}
                    readOnly
                    aria-label="Solana Actions URL"
                  />
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      if (audit.blinkUrl !== null) copyBlinkUrl(audit.blinkUrl);
                    }}
                    disabled={audit.blinkUrl === null}
                  >
                    Copy Blink URL
                  </button>
                </div>
                <p className="hint" aria-live="polite">
                  {copyState === "copied"
                    ? "Copied to clipboard."
                    : copyState === "failed"
                      ? "Copy failed: select the URL and copy it manually."
                      : "Signing writes the receipt as Memo v2 text. Nothing is swapped."}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
