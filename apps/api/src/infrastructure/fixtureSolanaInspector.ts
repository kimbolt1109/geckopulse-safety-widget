import type { PresetTokenArchetype, SplMintSecurity } from "@geckopulse/core";

import { findPresetToken } from "@/domain/presetMints";
import type { ReceiptTransactionInput, SolanaInspectorPort } from "@/domain/safetyService";
import { NotFoundError } from "@/lib/errors";
import { buildReceiptTransactionBase64 } from "@/lib/solanaReceipt";

/** A recorded issuer key so the dangerous fixture reads like a real mint. */
const FIXTURE_ISSUER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

const FIXTURE_SECURITY: Record<
  PresetTokenArchetype,
  Omit<SplMintSecurity, "mint" | "inspectedAt">
> = {
  LIQUID: {
    tokenProgram: "spl-token",
    decimals: 6,
    supplyRaw: "48500000000000",
    mintAuthority: null,
    freezeAuthority: null,
    permanentDelegate: null,
    transferFeeConfig: null,
    extensions: [],
    top10HolderPct: 18,
  },
  LONG_TAIL: {
    tokenProgram: "spl-token",
    decimals: 6,
    supplyRaw: "44660194000000",
    mintAuthority: null,
    freezeAuthority: null,
    permanentDelegate: null,
    transferFeeConfig: null,
    extensions: [],
    top10HolderPct: 46,
  },
  UNLOCK_OVERHANG: {
    tokenProgram: "spl-token",
    decimals: 9,
    supplyRaw: "2479166666666666",
    mintAuthority: null,
    freezeAuthority: null,
    permanentDelegate: null,
    transferFeeConfig: null,
    extensions: [],
    top10HolderPct: 58,
  },
  DANGEROUS_TOKEN_2022: {
    tokenProgram: "token-2022",
    decimals: 6,
    supplyRaw: "8266932270000",
    mintAuthority: FIXTURE_ISSUER,
    freezeAuthority: FIXTURE_ISSUER,
    permanentDelegate: FIXTURE_ISSUER,
    transferFeeConfig: { feeBps: 900, maxFeeRaw: "1000000" },
    extensions: ["transfer-fee", "permanent-delegate", "mint-close-authority"],
    top10HolderPct: 88,
  },
};

/** Recorded mint accounts, paired with the same mints as the market fixtures. */
export class FixtureSolanaInspector implements SolanaInspectorPort {
  async inspectMint(mint: string): Promise<SplMintSecurity> {
    const token = findPresetToken(mint);
    if (token === undefined) {
      throw new NotFoundError(`no recorded SPL mint account for ${mint}`);
    }
    return {
      mint: token.mint,
      ...FIXTURE_SECURITY[token.archetype ?? "LIQUID"],
      inspectedAt: "2026-12-01T09:00:00.000Z",
    };
  }

  async buildReceiptTransaction(input: ReceiptTransactionInput): Promise<string> {
    return buildReceiptTransactionBase64({ account: input.account, memo: input.memo });
  }
}
