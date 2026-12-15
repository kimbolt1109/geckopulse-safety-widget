const COINGECKO_URL = "https://www.coingecko.com";

/**
 * The visible attribution every screen must keep, paired with the API link
 * shown next to it. CoinGecko data is the only upstream source of truth here.
 */
export function CoinGeckoBadge() {
  return (
    <a
      className="cg-badge"
      href={COINGECKO_URL}
      target="_blank"
      rel="noreferrer noopener"
      aria-label="Data by CoinGecko, opens in a new tab"
    >
      <span className="cg-badge-dot" aria-hidden="true" />
      Data by CoinGecko
    </a>
  );
}
