import type { PresetTokenSummary } from "@geckopulse/core";

/**
 * The curated quick-select list. These mints are illustrative recordings for
 * the four contrasting risk shapes the console must teach, not live markets.
 */
export const PRESET_TOKENS: readonly PresetTokenSummary[] = [
  {
    mint: "FGM9BkdRwjWtiaFVfxiVPWcsLyEBgDuX7UZEr3Zp9U72",
    symbol: "HUSD",
    name: "Helio Dollar",
    archetype: "LIQUID",
    tagline: "Deep stablecoin pool with no mint or freeze authority.",
  },
  {
    mint: "Hu25TGnrKfGEtpwDqZdZp75cHyPDpwDrYahoqyTCZLWg",
    symbol: "GRID",
    name: "Gridmesh",
    archetype: "LONG_TAIL",
    tagline: "Long-tail DePIN mint: real revenue, almost no pool depth.",
  },
  {
    mint: "4NgPqFWUTXQk8szL11iVCHuUY3zuusGkpkq1Tg4DQ3hs",
    symbol: "NOVA",
    name: "Nova Compute",
    archetype: "UNLOCK_OVERHANG",
    tagline: "Small float, 33x FDV overhang, and ten wallets hold most of it.",
  },
  {
    mint: "G72CRPLL7182k1gW4upcbek91YrdxYcmV8j5hW1qFmUP",
    symbol: "AURUM",
    name: "Aurum Receipt",
    archetype: "DANGEROUS_TOKEN_2022",
    tagline: "Token-2022: live mint authority, permanent delegate, 9% transfer fee.",
  },
];

/** Look up a curated token by mint, or undefined when it is not preset. */
export function findPresetToken(mint: string): PresetTokenSummary | undefined {
  return PRESET_TOKENS.find((token) => token.mint === mint);
}
