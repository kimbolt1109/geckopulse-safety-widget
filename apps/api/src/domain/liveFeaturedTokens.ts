/**
 * Real Solana mints the live console offers as one-click picks. `coingeckoId` ties
 * each mint to its CoinGecko coin page; the contract fixtures under
 * `tests/fixtures/live/` prove every pair (the coin returned for `mint` has this id).
 * CoinGecko's `/coins/markets` rows carry no contract address, so the mint cannot be
 * discovered from them and is pinned here instead.
 */
export interface LiveFeaturedToken {
  mint: string;
  coingeckoId: string;
}

export const LIVE_FEATURED_TOKENS: readonly LiveFeaturedToken[] = [
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", coingeckoId: "usd-coin" },
  { mint: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", coingeckoId: "paypal-usd" },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", coingeckoId: "jupiter-exchange-solana" },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", coingeckoId: "bonk" },
  { mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", coingeckoId: "msol" },
];
