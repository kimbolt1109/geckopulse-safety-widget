import {
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

/** SPL Memo v2 program: the cheapest way to write a permanent receipt on chain. */
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

/**
 * The all-zero hash keeps recorded fixtures byte-identical. A live inspector
 * passes `getLatestBlockhash()` instead.
 */
export const PLACEHOLDER_BLOCKHASH = "11111111111111111111111111111111";

const MEMO_MAX_BYTES = 566;
const COMPUTE_UNIT_LIMIT = 60_000;
const COMPUTE_UNIT_PRICE_MICRO_LAMPORTS = 1_000;

export interface ReceiptTransactionRequest {
  /** Fee payer and receipt owner, as a base58 public key. */
  account: string;
  /** Memo body written by the Memo v2 instruction. */
  memo: string;
  blockhash?: string;
}

/**
 * Builds a real `@solana/web3.js` transaction: a compute-budget pair plus a
 * Memo v2 instruction carrying the safety receipt, serialized to base64.
 *
 * Throws when the account is not a valid public key or the memo exceeds the
 * Memo program's 566-byte limit, so callers validate before signing.
 */
export function buildReceiptTransactionBase64(request: ReceiptTransactionRequest): string {
  const memoBytes = Buffer.byteLength(request.memo, "utf8");
  if (memoBytes > MEMO_MAX_BYTES) {
    throw new RangeError(`memo must be at most ${MEMO_MAX_BYTES} bytes, got ${memoBytes}`);
  }

  const feePayer = new PublicKey(request.account);
  const transaction = new Transaction();
  transaction.feePayer = feePayer;
  transaction.recentBlockhash = request.blockhash ?? PLACEHOLDER_BLOCKHASH;
  transaction.add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: COMPUTE_UNIT_LIMIT }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: COMPUTE_UNIT_PRICE_MICRO_LAMPORTS,
    }),
    new TransactionInstruction({
      keys: [],
      programId: new PublicKey(MEMO_PROGRAM_ID),
      data: Buffer.from(request.memo, "utf8"),
    }),
  );

  return transaction
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");
}
