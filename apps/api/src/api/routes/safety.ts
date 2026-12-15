import { COINGECKO_ATTRIBUTION, COINGECKO_URL } from "@geckopulse/core";
import { Router } from "express";

import { parseTradeUsd } from "@/domain/safetyService";
import type { SafetyService } from "@/domain/safetyService";

export function safetyRouter(service: SafetyService): Router {
  const router = Router();

  router.get("/api/v1/tokens", async (_req, res) => {
    res.json({
      tokens: await service.listFeaturedTokens(),
      attribution: COINGECKO_ATTRIBUTION,
      attributionUrl: COINGECKO_URL,
    });
  });

  router.get("/api/v1/safety/:mint", async (req, res) => {
    const report = await service.auditToken(req.params.mint, parseTradeUsd(req.query.tradeUsd));
    res.json({
      ...report,
      attribution: COINGECKO_ATTRIBUTION,
      attributionUrl: COINGECKO_URL,
    });
  });

  return router;
}
