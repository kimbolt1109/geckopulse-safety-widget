import { createApp } from "@/app";
import { loadConfig } from "@/config";
import { ConfigError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";

function main(): void {
  const fallbackLogger = createLogger("info");

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    fallbackLogger.error("invalid configuration", {
      detail: error instanceof ConfigError ? error.message : String(error),
    });
    process.exitCode = 1;
    return;
  }

  const logger = createLogger(config.logLevel);
  const app = createApp(config);

  const server = app.listen(config.port, () => {
    logger.info("geckopulse api listening", {
      port: config.port,
      mode: config.dataMode,
      tier: config.coingeckoApiTier,
      rpc: new URL(config.solanaRpcUrl).origin,
      cluster: config.solanaCluster,
    });
  });

  const shutdown = (signal: string): void => {
    logger.info("shutting down", { signal });
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main();
