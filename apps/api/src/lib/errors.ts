/** Root of every error this service raises on purpose. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Misconfiguration detected at startup: fail fast rather than serve wrong data. */
export class ConfigError extends AppError {
  constructor(message: string) {
    super(message, 500, "config_error");
  }
}

/** A caller-supplied mint, account, or trade size is not acceptable. */
export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 422, "validation_error");
  }
}

/** The requested mint is well formed but neither source knows it. */
export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404, "not_found");
  }
}

/** CoinGecko refused the request with HTTP 429 even after retries. */
export class UpstreamRateLimitError extends AppError {
  constructor(message: string) {
    super(message, 429, "upstream_rate_limited");
  }
}

/** CoinGecko or a Solana RPC answered with something unusable. */
export class UpstreamServiceError extends AppError {
  constructor(message: string) {
    super(message, 502, "upstream_unavailable");
  }
}
