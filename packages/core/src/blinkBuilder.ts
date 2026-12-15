import type {
  SolanaActionGetResponse,
  SolanaActionLink,
  SolanaActionPostResponse,
  SolanaActionSpec,
  TailRiskReport,
} from "./models";

/** The credit every public surface must show. */
export const COINGECKO_ATTRIBUTION = "Data by CoinGecko";
export const COINGECKO_URL = "https://www.coingecko.com";

/** Trade sizes the Blink offers as one-click parameter links. */
export const ACTION_TRADE_SIZES_USD: readonly number[] = [100, 1_000, 10_000, 50_000];

function formatUsd(value: number): string {
  const rounded = Math.round(value);
  const digits = Math.abs(rounded).toString();
  let grouped = "";
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) grouped += ",";
    grouped += digits[index];
  }
  return `$${rounded < 0 ? `-${grouped}` : grouped}`;
}

function formatPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

function topSignalSentence(report: TailRiskReport): string {
  const ranked = [...report.signals].sort((left, right) => right.penalty - left.penalty);
  const worst = ranked[0];
  if (worst === undefined) return "No red flags fired against the recorded data.";
  const title = worst.title.endsWith(".") ? worst.title : `${worst.title}.`;
  return title;
}

/** Metadata block shared by the GET payload and the receipt text. */
export function buildSafetyActionSpec(report: TailRiskReport, iconUrl: string): SolanaActionSpec {
  const slippage = formatPct(report.swapImpact.estimatedSlippageBps / 100, 2);
  return {
    title: `GeckoPulse ${report.symbol} pre-swap check`,
    icon: iconUrl,
    description:
      `${report.name} scores ${report.score}/100 (${report.grade}) for a ` +
      `${formatUsd(report.tradeUsd)} swap, with about ${slippage} of estimated slippage. ` +
      `${topSignalSentence(report)} ${COINGECKO_ATTRIBUTION}.`,
    label: "Record safety receipt",
    disabled: false,
  };
}

/** Solana Actions v2 `GET` payload, including parameter links per trade size. */
export function buildSafetyActionGetResponse(
  report: TailRiskReport,
  actionUrl: string,
  iconUrl: string,
): SolanaActionGetResponse {
  const actions: SolanaActionLink[] = ACTION_TRADE_SIZES_USD.map((tradeUsd) => ({
    type: "transaction",
    label: `Record ${formatUsd(tradeUsd)} receipt`,
    href: `${actionUrl}?tradeUsd=${tradeUsd}`,
  }));

  return {
    type: "action",
    ...buildSafetyActionSpec(report, iconUrl),
    links: { actions },
  };
}

/** Longest symbol the memo carries; CoinGecko symbols are free text. */
const MEMO_SYMBOL_MAX_CHARS = 16;

/**
 * A token symbol is attacker-controlled text: strip anything that is not a plain
 * letter, digit or dot/dash so it cannot forge a `| grade=SAFE` field in the memo,
 * and cap its length so the memo stays under the Memo program limit.
 */
function memoSafeSymbol(symbol: string): string {
  const cleaned = symbol.replace(/[^A-Za-z0-9._-]/g, "").slice(0, MEMO_SYMBOL_MAX_CHARS);
  return cleaned === "" ? "UNKNOWN" : cleaned;
}

/**
 * The memo body written on chain. Kept under the 566-byte Memo program
 * limit and fully deterministic for a given report and account.
 */
export function buildSafetyActionMemoText(report: TailRiskReport, account: string): string {
  return [
    "GeckoPulse safety receipt",
    `mint=${report.mint}`,
    `symbol=${memoSafeSymbol(report.symbol)}`,
    `grade=${report.grade}`,
    `score=${report.score}`,
    `tradeUsd=${Math.round(report.tradeUsd)}`,
    `account=${account}`,
    COINGECKO_ATTRIBUTION,
  ].join(" | ");
}

/** Solana Actions v2 `POST` payload wrapping the serialized transaction. */
export function buildSafetyActionPostResponse(
  transactionBase64: string,
  report: TailRiskReport,
): SolanaActionPostResponse {
  return {
    type: "transaction",
    transaction: transactionBase64,
    message:
      `${report.symbol} scored ${report.score}/100 (${report.grade}) at ${formatUsd(report.tradeUsd)}. ` +
      `Sign to record the pre-swap safety receipt on Solana. ${COINGECKO_ATTRIBUTION}.`,
  };
}
