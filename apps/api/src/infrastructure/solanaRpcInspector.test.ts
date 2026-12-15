import { Connection, PublicKey } from "@solana/web3.js";
import type { AccountInfo, ParsedAccountData } from "@solana/web3.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SolanaRpcInspector } from "@/infrastructure/solanaRpcInspector";
import { NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";

const MINT = "G72CRPLL7182k1gW4upcbek91YrdxYcmV8j5hW1qFmUP";
const ISSUER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const CONTEXT = { slot: 1 };

function parsedMint(
  program: string,
  info: Record<string, unknown>,
): AccountInfo<ParsedAccountData> {
  return {
    executable: false,
    lamports: 1_000_000,
    owner: new PublicKey(TOKEN_2022_PROGRAM),
    data: { program, parsed: { type: "mint", info }, space: 234 },
  };
}

function mockAccount(account: AccountInfo<ParsedAccountData> | null): void {
  vi.spyOn(Connection.prototype, "getParsedAccountInfo").mockResolvedValue({
    context: CONTEXT,
    value: account,
  });
}

function mockHolders(uiAmounts: number[], supplyUi: number): void {
  vi.spyOn(Connection.prototype, "getTokenLargestAccounts").mockResolvedValue({
    context: CONTEXT,
    value: uiAmounts.map((uiAmount) => ({
      address: new PublicKey(ISSUER),
      amount: String(uiAmount),
      decimals: 0,
      uiAmount,
    })),
  });
  vi.spyOn(Connection.prototype, "getTokenSupply").mockResolvedValue({
    context: CONTEXT,
    value: { amount: String(supplyUi), decimals: 0, uiAmount: supplyUi },
  });
}

function inspector(): SolanaRpcInspector {
  return new SolanaRpcInspector("https://rpc.invalid", createLogger("error"));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SolanaRpcInspector.inspectMint", () => {
  it("reads a Token-2022 mint with a transfer fee, a permanent delegate, and live authorities", async () => {
    mockAccount(
      parsedMint("spl-token-2022", {
        decimals: 6,
        supply: "8266932270000",
        isInitialized: true,
        mintAuthority: ISSUER,
        freezeAuthority: ISSUER,
        extensions: [
          {
            extension: "transferFeeConfig",
            state: {
              newerTransferFee: { epoch: 700, maximumFee: 1_000_000, transferFeeBasisPoints: 900 },
              olderTransferFee: { epoch: 600, maximumFee: 0, transferFeeBasisPoints: 0 },
              transferFeeConfigAuthority: ISSUER,
              withdrawWithheldAuthority: ISSUER,
              withheldAmount: 0,
            },
          },
          { extension: "permanentDelegate", state: { delegate: ISSUER } },
        ],
      }),
    );
    mockHolders([60, 20, 8], 100);

    const security = await inspector().inspectMint(MINT);

    expect(security.tokenProgram).toBe("token-2022");
    expect(security.decimals).toBe(6);
    expect(security.supplyRaw).toBe("8266932270000");
    expect(security.mintAuthority).toBe(ISSUER);
    expect(security.freezeAuthority).toBe(ISSUER);
    expect(security.permanentDelegate).toBe(ISSUER);
    expect(security.transferFeeConfig).toEqual({ feeBps: 900, maxFeeRaw: "1000000" });
    expect(security.extensions).toEqual(["transfer-fee-config", "permanent-delegate"]);
    expect(security.top10HolderPct).toBe(88);
  });

  it("reads a classic SPL mint with revoked authorities and no extensions", async () => {
    mockAccount(
      parsedMint("spl-token", {
        decimals: 6,
        supply: "48500000000000",
        isInitialized: true,
        mintAuthority: null,
        freezeAuthority: null,
      }),
    );
    mockHolders([10, 8], 100);

    const security = await inspector().inspectMint(MINT);

    expect(security.tokenProgram).toBe("spl-token");
    expect(security.mintAuthority).toBeNull();
    expect(security.freezeAuthority).toBeNull();
    expect(security.permanentDelegate).toBeNull();
    expect(security.transferFeeConfig).toBeNull();
    expect(security.extensions).toEqual([]);
    expect(security.top10HolderPct).toBe(18);
  });

  it("reports unknown holder concentration when the largest-accounts call fails", async () => {
    mockAccount(
      parsedMint("spl-token", {
        decimals: 6,
        supply: "1",
        mintAuthority: null,
        freezeAuthority: null,
      }),
    );
    vi.spyOn(Connection.prototype, "getTokenLargestAccounts").mockRejectedValue(
      new Error("429 Too Many Requests"),
    );
    vi.spyOn(Connection.prototype, "getTokenSupply").mockResolvedValue({
      context: CONTEXT,
      value: { amount: "1", decimals: 0, uiAmount: 1 },
    });

    const security = await inspector().inspectMint(MINT);

    expect(security.top10HolderPct).toBeNull();
  });

  it("raises NotFoundError when the mint account does not exist", async () => {
    mockAccount(null);

    await expect(inspector().inspectMint(MINT)).rejects.toBeInstanceOf(NotFoundError);
  });
});
