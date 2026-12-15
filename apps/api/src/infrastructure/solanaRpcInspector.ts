import { Connection, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import type { SplMintSecurity, TokenProgram, TransferFeeConfig } from "@geckopulse/core";

import type {
  ReceiptSimulation,
  ReceiptTransactionInput,
  SolanaInspectorPort,
} from "@/domain/safetyService";
import { NotFoundError, UpstreamServiceError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { buildReceiptTransactionBase64 } from "@/lib/solanaReceipt";

const HOLDER_SAMPLE_SIZE = 10;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readNullableString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

function readNumberish(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/_/g, "-")
    .toLowerCase();
}

function readTransferFee(extensions: readonly Record<string, unknown>[]): TransferFeeConfig | null {
  for (const extension of extensions) {
    if (toKebabCase(String(extension.extension ?? "")) !== "transfer-fee-config") continue;
    const state = asRecord(extension.state);
    if (state === null) continue;
    const newer = asRecord(state.newerTransferFee) ?? state;
    const feeBps = readNumberish(newer, "transferFeeBasisPoints");
    if (feeBps === null) continue;
    const maxFee = readNumberish(newer, "maximumFee");
    return { feeBps, maxFeeRaw: String(maxFee ?? 0) };
  }
  return null;
}

/**
 * Real Solana RPC inspector: reads the parsed mint account (SPL Token or
 * Token-2022), derives top-10 concentration from the largest accounts, and
 * builds a signed-ready receipt transaction with Memo v2.
 */
export class SolanaRpcInspector implements SolanaInspectorPort {
  private readonly connection: Connection;

  constructor(
    rpcUrl: string,
    private readonly logger: Logger,
  ) {
    this.connection = new Connection(rpcUrl, "confirmed");
  }

  async inspectMint(mint: string): Promise<SplMintSecurity> {
    const pubkey = this.toPublicKey(mint);

    let accountInfo: Awaited<ReturnType<Connection["getParsedAccountInfo"]>>;
    try {
      accountInfo = await this.connection.getParsedAccountInfo(pubkey, "confirmed");
    } catch (error) {
      throw new UpstreamServiceError(`Solana RPC could not load mint ${mint}: ${describe(error)}`);
    }
    if (accountInfo.value === null) {
      throw new NotFoundError(`mint ${mint} does not exist on the configured Solana RPC`);
    }

    // `program` is a sibling of `parsed` on the account data, not a child of it.
    const data = asRecord(accountInfo.value.data);
    const parsed = asRecord(data?.parsed);
    const info = asRecord(parsed?.info);
    if (data === null || parsed === null || info === null) {
      throw new UpstreamServiceError(`account ${mint} is not an SPL Token or Token-2022 mint`);
    }

    const rawExtensions = Array.isArray(info.extensions) ? info.extensions : [];
    const extensions = rawExtensions
      .map((entry) => asRecord(entry))
      .filter((entry): entry is Record<string, unknown> => entry !== null);

    return {
      mint,
      tokenProgram: this.readTokenProgram(data.program),
      decimals: readNumberish(info, "decimals") ?? 0,
      supplyRaw: String(info.supply ?? "0"),
      mintAuthority: readNullableString(info, "mintAuthority"),
      freezeAuthority: readNullableString(info, "freezeAuthority"),
      permanentDelegate: this.readPermanentDelegate(extensions) ?? null,
      transferFeeConfig: readTransferFee(extensions),
      extensions: extensions.map((entry) => toKebabCase(String(entry.extension ?? ""))),
      top10HolderPct: await this.readHolderConcentration(pubkey),
      inspectedAt: new Date().toISOString(),
    } satisfies SplMintSecurity;
  }

  async buildReceiptTransaction(input: ReceiptTransactionInput): Promise<string> {
    let blockhash: string | undefined;
    try {
      const latest = await this.connection.getLatestBlockhash("confirmed");
      blockhash = latest.blockhash;
    } catch (error) {
      this.logger.warn("could not fetch a recent blockhash; using a placeholder", {
        detail: describe(error),
      });
    }
    return buildReceiptTransactionBase64({
      account: input.account,
      memo: input.memo,
      blockhash,
    });
  }

  /**
   * Read-only preflight. The receipt is unsigned, so signature verification is off, and the
   * blockhash is swapped for the node's latest so a stale one cannot fail the dry run.
   * Only the VersionedTransaction overload of `simulateTransaction` accepts these options.
   */
  async simulateReceipt(transactionBase64: string): Promise<ReceiptSimulation> {
    try {
      const legacy = Transaction.from(Buffer.from(transactionBase64, "base64"));
      const simulation = await this.connection.simulateTransaction(
        new VersionedTransaction(legacy.compileMessage()),
        { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" },
      );
      const error = simulation.value.err;
      return {
        ok: error === null,
        unitsConsumed: simulation.value.unitsConsumed ?? null,
        error: error === null ? null : typeof error === "string" ? error : JSON.stringify(error),
      };
    } catch (error) {
      return { ok: false, unitsConsumed: null, error: describe(error) };
    }
  }

  private toPublicKey(mint: string): PublicKey {
    try {
      return new PublicKey(mint);
    } catch {
      throw new NotFoundError(`mint ${mint} is not a Solana public key`);
    }
  }

  private readTokenProgram(program: unknown): TokenProgram {
    return typeof program === "string" && program.includes("2022") ? "token-2022" : "spl-token";
  }

  private readPermanentDelegate(extensions: readonly Record<string, unknown>[]): string | null {
    for (const extension of extensions) {
      if (toKebabCase(String(extension.extension ?? "")) !== "permanent-delegate") continue;
      const state = asRecord(extension.state);
      if (state === null) continue;
      return readNullableString(state, "delegate");
    }
    return null;
  }

  private async readHolderConcentration(pubkey: PublicKey): Promise<number | null> {
    try {
      const [largest, supply] = await Promise.all([
        this.connection.getTokenLargestAccounts(pubkey, "confirmed"),
        this.connection.getTokenSupply(pubkey, "confirmed"),
      ]);
      const total = supply.value.uiAmount ?? 0;
      if (total <= 0) return null;

      const top = largest.value
        .slice(0, HOLDER_SAMPLE_SIZE)
        .reduce((sum, account) => sum + (account.uiAmount ?? 0), 0);
      return Math.round((top / total) * 10_000) / 100;
    } catch (error) {
      this.logger.warn("could not read largest token accounts", { detail: describe(error) });
      return null;
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
