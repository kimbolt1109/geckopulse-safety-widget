# 002. Server proxy and Solana Actions architecture

Date: 2026-12-04
Status: accepted

## Context

A pre-swap safety check is only useful if a seller cannot quietly feed the buyer a flattering
number. Two constraints followed from that:

1. CoinGecko's Demo and Pro keys are billed per account. Any key shipped to a browser is a
   published key, so the browser cannot be the thing that calls CoinGecko.
2. Solana Actions v2 `GET` responses must return an absolute icon URL, and the `POST` must return
   a serialized transaction. A Blink client only ever sees bytes, so the receipt has to be built
   where the verdict is known.

The team also has to demo the product without a paid key, and the same code must be able to run
against the real APIs once someone supplies one.

## Decision

- **The browser talks to `apps/api` and nothing else.** `apps/web/src/config.ts` reads exactly one
  variable, `VITE_API_BASE_URL`; `apps/api` owns the CoinGecko key (`x-cg-demo-api-key` or
  `x-cg-pro-api-key`), the Solana RPC endpoint, and the CORS allowance for `/api/*`. The key is
  never defaulted: `loadConfig` throws `ConfigError` at startup when `APP_DATA_MODE=live` and the
  key is blank, so a misconfigured deploy fails loudly instead of silently degrading.
- **Two ports, two adapter pairs.** `MarketDataPort` and `SolanaInspectorPort` are declared in
  `domain/safetyService.ts`; `infrastructure/` holds a live adapter and a recorded adapter for
  each. `APP_DATA_MODE` selects the pair inside `createApp` (the composition root), so no domain
  or route module knows which one is in use. The integration suite injects the fixture pair
  explicitly instead of relying on the environment.
- **Scoring stays pure and deterministic.** `assessTokenRisk(market, splSecurity, tradeUsd)` in
  `packages/core` never reads the clock, the network, or the config. The report timestamp is the
  market's `observedAt`, so identical inputs (including the recorded fixtures) produce
  byte-identical reports.
- **The receipt is a Memo v2 instruction, not a transfer.** `POST /api/actions/safety-check/:mint`
  returns a transaction with a compute-budget limit, a compute-budget price, and a Memo v2
  instruction carrying the verdict and the caller's account. The signing wallet pays for its own
  transaction and no funds move. The Blink therefore cannot be mistaken for a swap and does not
  need a program of its own.
- **Trade size is a first-class action parameter.** The `GET` response advertises one link per
  size (`?tradeUsd=100` … `?tradeUsd=50000`) so a Blink renders real buttons rather than a form,
  and the `POST` accepts the size from the query string or the JSON body.
- **Holder concentration is read on chain.** CoinGecko does not publish top-10 distribution for
  Solana tokens, so the live inspector derives it from `getTokenLargestAccounts` against
  `getTokenSupply`. When it cannot be measured, `top10HolderPct` is `null`: the report says
  `unknown` and emits an `INFO` signal instead of pretending the concentration is 0.
- **Pool depth in live mode is a documented proxy.** CoinGecko publishes 24 h volume but no pool
  depth; the live client prices slippage against volume x 0.4. Fixtures carry measured depth.
  GeckoTerminal pools would replace this, and that is recorded as follow-up work, not hidden.
- **Thin adapters live in `lib/`, not sideways in `infrastructure/`.** `buildReceiptTransactionBase64`
  is shared by both inspectors and imports only `@solana/web3.js`, so it sits in
  `lib/solanaReceipt.ts`; infrastructure modules never import each other.
- **`apps/web` imports only types from `@geckopulse/core`.** The core package emits CommonJS for
  the API; a type-only import is erased at build time, so Vite never has to interpret CommonJS
  interop and the browser bundle stays free of server code.
- **`parse5` is pinned in `pnpm-workspace.yaml`.** jsdom parses HTML through parse5 and is tested
  against the 7.2.x line. pnpm 11 no longer reads `pnpm.overrides` from `package.json` (it warns
  that the field is ignored), so the pin lives in the workspace file that pnpm 11 does read.

## Consequences

- The key never reaches a browser, and the failure mode of a missing key is a refused start, not a
  silent empty report.
- Swapping fixture for live data is a config change, and the whole test suite runs offline with
  no key, no RPC, and no network.
- Live-mode behaviour (real CoinGecko payloads, real Devnet mint accounts, a real Blink run on
  `dial.to`) cannot be verified in this environment; it is listed in `HUMAN_WORK_LIST.md` with
  the exact commands to run.
- The receipt proves _when_ a check happened and _what_ it said, not that the swap is safe. The
  UI and every payload say so: nothing is swapped or transferred.
- Two adapters per port mean a change to CoinGecko or web3.js is contained in one file, and the
  fixture adapters must be kept in step with the models by the type checker.
