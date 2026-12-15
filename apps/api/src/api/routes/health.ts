import { COINGECKO_ATTRIBUTION, COINGECKO_URL } from "@geckopulse/core";
import { Router } from "express";

import type { Config } from "@/config";

export function healthRouter(config: Config): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      mode: config.dataMode,
      attribution: COINGECKO_ATTRIBUTION,
      attributionUrl: COINGECKO_URL,
    });
  });

  return router;
}
