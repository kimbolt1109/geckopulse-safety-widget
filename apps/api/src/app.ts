import express from "express";
import type { Express, NextFunction, Request, Response } from "express";

import { actionsRouter } from "@/api/routes/actions";
import { healthRouter } from "@/api/routes/health";
import { iconRouter } from "@/api/routes/icon";
import { safetyRouter } from "@/api/routes/safety";
import type { Config } from "@/config";
import { SafetyService } from "@/domain/safetyService";
import type { MarketDataPort, SolanaInspectorPort } from "@/domain/safetyService";
import { CoinGeckoClient } from "@/infrastructure/coingeckoClient";
import { FixtureCoinGeckoClient } from "@/infrastructure/fixtureCoingeckoClient";
import { FixtureSolanaInspector } from "@/infrastructure/fixtureSolanaInspector";
import { GeckoTerminalClient } from "@/infrastructure/geckoTerminalClient";
import { SolanaRpcInspector } from "@/infrastructure/solanaRpcInspector";
import { AppError, ConfigError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { Logger } from "@/lib/logger";

export interface AppPorts {
  market: MarketDataPort;
  inspector: SolanaInspectorPort;
}

/**
 * The Solana Actions CORS set: the spec's minimum three headers plus the version-negotiation
 * request headers and the exposed response headers that `@solana/actions` ships as
 * `ACTIONS_CORS_HEADERS`. Without Allow-Headers for the `X-Accept-*` pair a browser Blink
 * client's preflight fails; without Expose-Headers it cannot read the version headers.
 */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
};

const CORS_PATHS = ["/api", "/actions.json", "/icon.svg"];

function needsCors(path: string): boolean {
  return CORS_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

const CLIENT_ERROR_MESSAGES: Record<number, string> = {
  400: "malformed request body",
  413: "request body is too large",
};

/** The 4xx status Express body parsing attaches to a bad request, or null for anything else. */
function clientErrorStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" && status >= 400 && status < 500 ? status : null;
}

/**
 * Every error body carries a top-level `message` (the Solana Actions ActionError
 * shape Blink clients display) next to the structured `error` object.
 */
function errorBody(code: string, message: string): { message: string; error: object } {
  return { message, error: { code, message } };
}

function defaultPorts(config: Config, logger: Logger): AppPorts {
  if (config.dataMode === "live") {
    if (config.coingeckoApiTier !== "public" && config.coingeckoApiKey === null) {
      throw new ConfigError(
        `APP_COINGECKO_API_TIER=${config.coingeckoApiTier} requires APP_COINGECKO_API_KEY`,
      );
    }
    return {
      market: new CoinGeckoClient({
        apiKey: config.coingeckoApiKey,
        tier: config.coingeckoApiTier,
        logger,
        dex: new GeckoTerminalClient({ logger }),
      }),
      inspector: new SolanaRpcInspector(config.solanaRpcUrl, logger),
    };
  }
  return { market: new FixtureCoinGeckoClient(), inspector: new FixtureSolanaInspector() };
}

/**
 * Composition root: picks the concrete ports for the configured data mode
 * (unless tests pass their own) and wires them into the service and routes.
 */
export function createApp(config: Config, ports?: AppPorts): Express {
  const logger = createLogger(config.logLevel);
  const resolved = ports ?? defaultPorts(config, logger);
  const service = new SafetyService(resolved.market, resolved.inspector);

  const app = express();
  app.disable("x-powered-by");

  // CORS first, so body-parse failures (400/413) still reach a browser-based Blink client.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (needsCors(req.path)) {
      for (const [name, value] of Object.entries(CORS_HEADERS)) res.setHeader(name, value);
    }
    next();
  });
  app.use(express.json({ limit: "32kb" }));

  app.use(healthRouter(config));
  app.use(safetyRouter(service));
  app.use(
    actionsRouter(service, { cluster: config.solanaCluster, publicBaseUrl: config.publicBaseUrl }),
  );
  app.use(iconRouter());

  app.use((req: Request, res: Response) => {
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    res.status(404).json(errorBody("not_found", `no route for ${req.method} ${req.path}`));
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      if (err.status >= 500) {
        logger.error("request failed", { path: req.path, code: err.code, detail: err.message });
      }
      res.status(err.status).json(errorBody(err.code, err.message));
      return;
    }
    const clientStatus = clientErrorStatus(err);
    if (clientStatus !== null) {
      const message = CLIENT_ERROR_MESSAGES[clientStatus] ?? "request could not be processed";
      res.status(clientStatus).json(errorBody("bad_request", message));
      return;
    }
    logger.error("unhandled error", {
      path: req.path,
      detail: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json(errorBody("internal_error", "internal server error"));
  });

  return app;
}
