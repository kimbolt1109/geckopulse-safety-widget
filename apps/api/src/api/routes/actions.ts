import {
  buildSafetyActionGetResponse,
  buildSafetyActionPostResponse,
  COINGECKO_ATTRIBUTION,
  COINGECKO_URL,
} from "@geckopulse/core";
import { Router } from "express";
import type { Request, Response } from "express";

import type { SolanaCluster } from "@/config";
import { parseTradeUsd } from "@/domain/safetyService";
import type { SafetyService } from "@/domain/safetyService";
import { ValidationError } from "@/lib/errors";

/** Solana Actions metadata, as required by Blink clients. */
export const ACTION_VERSION = "2.2";

/** CAIP-2 chain ids, as published in `@solana/actions` `BLOCKCHAIN_IDS`. */
export const BLOCKCHAIN_IDS_BY_CLUSTER: Record<SolanaCluster, string> = {
  devnet: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  "mainnet-beta": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  testnet: "solana:4uhcVJyU9pJkvQyS88uRDiswHXSCkY3z",
};

export interface ActionsRouterOptions {
  cluster: SolanaCluster;
  /** Public origin used for absolute icon and link URLs; derived from the request when null. */
  publicBaseUrl: string | null;
}

const ACTION_PATH = "/api/actions/safety-check";

function originOf(req: Request, publicBaseUrl: string | null): string {
  return publicBaseUrl ?? `${req.protocol}://${req.get("host") ?? "localhost"}`;
}

function readAccount(body: unknown): string {
  if (typeof body !== "object" || body === null) {
    throw new ValidationError("body must be a JSON object with an account field");
  }
  const account = (body as Record<string, unknown>).account;
  if (typeof account !== "string") {
    throw new ValidationError("account must be a base58-encoded Solana public key");
  }
  return account;
}

function readBodyTradeUsd(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return undefined;
  return (body as Record<string, unknown>).tradeUsd;
}

export function actionsRouter(service: SafetyService, options: ActionsRouterOptions): Router {
  const router = Router();
  const blockchainIds = BLOCKCHAIN_IDS_BY_CLUSTER[options.cluster];

  const applyActionHeaders = (res: Response): void => {
    res.setHeader("X-Action-Version", ACTION_VERSION);
    res.setHeader("X-Blockchain-Ids", blockchainIds);
  };

  router.get("/actions.json", (_req, res) => {
    res.json({
      rules: [{ pathPattern: `${ACTION_PATH}/*`, apiPath: `${ACTION_PATH}/*` }],
    });
  });

  router.options(`${ACTION_PATH}/:mint`, (_req, res) => {
    applyActionHeaders(res);
    res.status(204).end();
  });

  router.get(`${ACTION_PATH}/:mint`, async (req, res) => {
    const mint = req.params.mint;
    const report = await service.auditToken(mint, parseTradeUsd(req.query.tradeUsd));
    const origin = originOf(req, options.publicBaseUrl);

    applyActionHeaders(res);
    res.json(
      buildSafetyActionGetResponse(report, `${origin}${ACTION_PATH}/${mint}`, `${origin}/icon.svg`),
    );
  });

  router.post(`${ACTION_PATH}/:mint`, async (req, res) => {
    const mint = req.params.mint;
    const account = readAccount(req.body);
    const tradeUsd = parseTradeUsd(req.query.tradeUsd ?? readBodyTradeUsd(req.body));
    const receipt = await service.createSafetyActionReceipt(mint, account, tradeUsd);

    applyActionHeaders(res);
    res.json({
      ...buildSafetyActionPostResponse(receipt.transactionBase64, receipt.report),
      attribution: COINGECKO_ATTRIBUTION,
      attributionUrl: COINGECKO_URL,
      receipt: {
        memo: receipt.memoText,
        simulation: receipt.simulation,
      },
    });
  });

  return router;
}
