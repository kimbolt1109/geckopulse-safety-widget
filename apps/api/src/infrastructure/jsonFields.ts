/** Narrow helpers for reading untyped upstream JSON without ever using `any`. */

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

/**
 * A finite number from a JSON number or a numeric string. CoinGecko sends numbers;
 * GeckoTerminal sends the same figures as strings, some with 150 digits.
 */
export function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Walks `path` through nested objects and reads a number, or null when any hop is absent. */
export function readNestedNumber(root: unknown, path: readonly string[]): number | null {
  let current: unknown = root;
  for (const key of path) {
    const record = asRecord(current);
    if (record === null) return null;
    current = record[key];
  }
  return readNumber(current);
}

/** A strictly positive figure, or null: upstreams report 0 for "not verified". */
export function positiveOrNull(value: number | null): number | null {
  return value !== null && value > 0 ? value : null;
}
