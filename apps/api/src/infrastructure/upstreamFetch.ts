import { NotFoundError, UpstreamRateLimitError, UpstreamServiceError } from "@/lib/errors";

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_RETRY_BASE_DELAY_MS = 250;
const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_RETRY_AFTER_MS = 5_000;

export interface UpstreamRequest {
  /** Human name used in error messages, e.g. "CoinGecko". */
  provider: string;
  /** What is being fetched, e.g. "market for <mint>". */
  subject: string;
  headers: Record<string, string>;
  maxAttempts?: number;
  retryBaseDelayMs?: number;
  timeoutMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** `Retry-After` in whole or fractional seconds, capped; HTTP-date values are ignored. */
export function retryAfterMs(header: string | null): number | null {
  if (header === null) return null;
  const seconds = Number(header.trim());
  if (header.trim() === "" || !Number.isFinite(seconds) || seconds < 0) return null;
  return Math.min(Math.round(seconds * 1000), MAX_RETRY_AFTER_MS);
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * GET a JSON document from a public CoinGecko-family API. Retries HTTP 429 with
 * exponential backoff (or the server's `Retry-After`), maps 404 to NotFoundError,
 * and turns network failures, other non-2xx statuses and bad JSON into a 502.
 */
export async function fetchUpstreamJson(url: URL, request: UpstreamRequest): Promise<unknown> {
  const maxAttempts = request.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseDelayMs = request.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
  const { provider, subject } = request;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: request.headers,
        signal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      throw new UpstreamServiceError(
        `${provider} could not be reached for ${subject}: ${describeFailure(error)}`,
      );
    }

    if (response.status === 429) {
      if (attempt < maxAttempts) {
        await sleep(
          retryAfterMs(response.headers.get("retry-after")) ?? baseDelayMs * 2 ** (attempt - 1),
        );
        continue;
      }
      throw new UpstreamRateLimitError(`${provider} rate-limited the request for ${subject}`);
    }
    if (response.status === 404) {
      throw new NotFoundError(`${provider} has no record for ${subject}`);
    }
    if (!response.ok) {
      throw new UpstreamServiceError(`${provider} answered ${response.status} for ${subject}`);
    }

    try {
      return (await response.json()) as unknown;
    } catch {
      throw new UpstreamServiceError(`${provider} returned invalid JSON for ${subject}`);
    }
  }
  throw new UpstreamRateLimitError(`${provider} rate-limited the request for ${subject}`);
}
