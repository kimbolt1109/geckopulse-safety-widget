# GeckoPulse Mini — Pre-Swap Tail-Risk Guard & Solana Actions Safety Receipt

GeckoPulse Mini grades a Solana token **before** you sign a swap. Paste a mint, pick a trade
size, and get a 0-100 tail-risk score mapped to a traffic-light grade
(`SAFE` / `CAUTION` / `HIGH_RISK` / `CRITICAL`), the slippage the trade would eat against real
pool depth, the FDV/market-cap unlock overhang, top-10 holder concentration, and every SPL or
Token-2022 permission that can hurt you (mint authority, freeze authority, permanent delegate,
transfer fee). The same verdict is exposed as a **Solana Action (Blink)** that writes the check
on chain as a Memo v2 receipt, so a pre-trade risk check becomes a public, timestamped artifact.

Market data comes from CoinGecko; on-chain mint permissions come from Solana RPC. The API is
read-only and free to query; a Blink only records a memo, it never moves funds.
[Data by CoinGecko](https://www.coingecko.com) — the attribution is required by CoinGecko's terms
and is rendered on every screen and inside every Actions payload.

## For judges — Long Tail (Superteam × CoinGecko), Consumer Apps track

- **What:** a pre-swap tail-risk grade (0–100, `SAFE`/`CAUTION`/`HIGH_RISK`/`CRITICAL`) for any
  Solana mint at a chosen trade size, plus a Solana Action that records the check on-chain as a
  Memo v2 receipt. It never swaps or moves funds.
- **Who for:** everyday Solana traders about to sign a swap into a long-tail token, and wallet or
  dApp surfaces that want to show a checkable verdict before signature.
- **Why Solana + CoinGecko:** CoinGecko supplies the market facts (price, market cap, FDV, volume)
  proxied server-side; Solana RPC supplies the SPL/Token-2022 permissions (mint/freeze authority,
  permanent delegate, transfer fee) that actually decide whether a mint is safe to touch. The
  long-tail gap this fills — thin pools, FDV overhang, concentrated holders — is invisible in
  headline price charts.
- **Try it (no key needed):** run `pnpm run setup`, then `pnpm run build`, then `pnpm run dev`
  (API, fixture mode), then `pnpm --filter @geckopulse/web dev` and open
  <http://localhost:5173>. Pick `GRID`,
  drag the trade size to $50,000, then open `AURUM`. Keyless live CoinGecko shapes (contract,
  markets, GeckoTerminal) were re-verified against the public hosts on 2026-12-09; keyed
  demo/pro live mode is unverified — needs a CoinGecko Analyst/Demo key (see `SUBMISSION.md`).
- **Demo:** shot-by-shot script in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md); submission
  checklist in [SUBMISSION.md](SUBMISSION.md). Deadline 2026-12-15 23:59:59 UTC.

## How Coingecko API is used

CoinGecko data decides most of the score. Every call runs server-side in `apps/api`
(`coingeckoClient.ts`, `geckoTerminalClient.ts`); the browser talks only to our API and never
holds a key.

| Endpoint                                                                          | What the product does with it                                                                                                                                                              |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /coins/solana/contract/{mint}`                                               | Price, market cap, fully diluted valuation and 24 h volume for the pasted mint. FDV / market cap drives the unlock-overhang penalty; volume / market cap drives the thin-turnover penalty. |
| `GET /coins/markets?ids=...`                                                      | The live featured-token list (USDC, PYUSD, JUP, BONK, mSOL) with each token's CoinGecko rank.                                                                                              |
| GeckoTerminal (CoinGecko's on-chain DEX API) `GET /networks/solana/tokens/{mint}` | Pool reserves in USD. This is the depth the slippage estimate uses at the chosen trade size, and it also covers new mints CoinGecko does not list yet.                                     |

Hosts: `public` (keyless, rate limited), `demo` (`x-cg-demo-api-key`) or `pro`
(`x-cg-pro-api-key`), with 429 backoff and a short cache. **Data by CoinGecko** is shown on every
screen and inside every JSON and Solana Actions payload.

## How Solana is used

- **Mint permissions from Solana RPC** (`solanaRpcInspector.ts`, `getParsedAccountInfo`): SPL Token
  or Token-2022, mint authority, freeze authority and the Token-2022 extension list (permanent
  delegate, transfer-fee config, transfer hook and more). A live mint authority (-45) and a live
  permanent delegate (-40) are the two largest penalties in the score.
- **Holder concentration** (`getTokenLargestAccounts`): top-10 share of supply. Public mainnet RPC
  often rate-limits this call; the report then says "unknown" instead of guessing.
- **Solana Actions / Blinks v2** (`GET /actions.json`, `GET`/`POST /api/actions/safety-check/{mint}`):
  the same verdict as a Blink. Signing it writes a Memo v2 receipt on chain. Nothing is swapped and
  no funds move.

## Screenshots

| Fixture: `GRID` at $1,000 (`CAUTION`)                        | Fixture: same mint at $50,000 (`HIGH_RISK`, 33.8% slippage)          |
| ------------------------------------------------------------ | -------------------------------------------------------------------- |
| ![GRID at $1,000](docs/screenshots/01-grid-1000-caution.png) | ![GRID at $50,000](docs/screenshots/02-grid-50000-high-risk.png)     |
| **Fixture: `AURUM` Token-2022 mint (`CRITICAL`)**            | **Live, keyless CoinGecko + Solana mainnet: real BONK (2026-12-15)** |
| ![AURUM](docs/screenshots/03-aurum-token2022-critical.png)   | ![Live BONK](docs/screenshots/04-live-bonk-keyless-coingecko.png)    |

## Live mode without a key (verified 2026-12-15)

Judges can see real data with no CoinGecko key. After `pnpm run setup` and `pnpm run build`:

```powershell
$env:APP_DATA_MODE="live"; $env:APP_COINGECKO_API_TIER="public"
$env:APP_SOLANA_CLUSTER="mainnet-beta"; $env:APP_SOLANA_RPC_URL="https://api.mainnet-beta.solana.com"
node apps/api/dist/index.js                     # terminal 1: API on http://localhost:3001
pnpm --filter @geckopulse/web dev               # terminal 2: console on http://localhost:5173
```

(POSIX: `APP_DATA_MODE=live APP_COINGECKO_API_TIER=public ... node apps/api/dist/index.js`.)
Observed on 2026-12-15 with real data (raw JSON in
[docs/evidence/live-keyless-2026-12-15/](docs/evidence/live-keyless-2026-12-15/)): BONK at $1,000
graded `SAFE` 100 (pool depth about $1.25M, 4 bps slippage, no authorities); WIF at $50,000
graded `SAFE` 84 (112 bps slippage, depth `MODERATE`); PYUSD graded `CRITICAL` because its
Token-2022 mint has a live mint authority, freeze authority and permanent delegate. That is true
of an issuer-controlled stablecoin by design: GeckoPulse reports what the mint _can_ do, not the
issuer's intent. Top-10 holder share came back "unknown" on the public RPC (rate limited).

## Built during the hackathon

This is a new project written for Long Tail from 1 Dec 2026. It is not an existing product with
a new feature.

## Contents

- [For judges — Long Tail (Superteam × CoinGecko), Consumer Apps track](#for-judges--long-tail-superteam--coingecko-consumer-apps-track)
- [How Coingecko API is used](#how-coingecko-api-is-used)
- [How Solana is used](#how-solana-is-used)
- [Screenshots](#screenshots)
- [Live mode without a key (verified 2026-12-15)](#live-mode-without-a-key-verified-2026-12-15)
- [Built during the hackathon](#built-during-the-hackathon)
- [Architecture](#architecture)
- [Quickstart](#quickstart)
- [Commands](#commands)
- [Scoring, in one paragraph](#scoring-in-one-paragraph)
- [Fixtures](#fixtures)
- [Docs](#docs)

## Architecture

Three pnpm workspace packages, one direction of dependencies:

```
apps/web  ──types──┐
                   ├──> packages/core   (pure TypeScript domain: scoring + Blink builders)
apps/api  ─────────┘
```

- **`packages/core`** (`@geckopulse/core`) — zero I/O, zero env, zero framework imports. It owns
  the models, the deterministic scoring engine (`assessTokenRisk`, `validateSolanaMint`,
  `estimateSwapImpact`), and the pure Solana Actions metadata/receipt builders. Published through
  a single barrel.
- **`apps/api`** (`@geckopulse/api`) — Express 5. `api/` routes only call `domain/`; `domain/`
  defines `MarketDataPort` and `SolanaInspectorPort`; `infrastructure/` implements them against
  CoinGecko (`coingeckoClient.ts`, demo/pro hosts, 429 backoff, TTL cache), recorded fixtures
  (`fixtureCoingeckoClient.ts`), real Solana RPC via `@solana/web3.js`
  (`solanaRpcInspector.ts`), and deterministic recorded mint accounts
  (`fixtureSolanaInspector.ts`). `apps/api/src/app.ts` is the composition root and the only
  place that picks concrete ports; `apps/api/src/index.ts` loads config once and starts the server.
- **`apps/web`** (`@geckopulse/web`) — React 19 + Vite. `apps/web/src/features/token-audit/` holds the hook and
  the console panel together; `apps/web/src/features/attribution/` holds the mandatory CoinGecko badge.
  `apps/web/src/config.ts` reads exactly one variable, `VITE_API_BASE_URL`. No key ever reaches the browser.

The browser talks only to `apps/api`. `apps/api` holds the CoinGecko key and the Solana RPC
endpoint, and it is the only process that touches either upstream.

### Endpoints

| Method  | Path                                 | Purpose                                                                                                              |
| ------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| GET     | `/health`                            | `{ status, mode, attribution, attributionUrl }`                                                                      |
| GET     | `/api/v1/tokens`                     | The featured tokens the console offers                                                                               |
| GET     | `/api/v1/safety/:mint?tradeUsd=1000` | Full tail-risk report (422 on a bad mint or size)                                                                    |
| GET     | `/actions.json`                      | Solana Actions rule mapping for Blink clients                                                                        |
| OPTIONS | `/api/actions/safety-check/:mint`    | CORS preflight with `X-Action-Version: 2.2`                                                                          |
| GET     | `/api/actions/safety-check/:mint`    | Actions v2 GET payload with per-size parameter links                                                                 |
| POST    | `/api/actions/safety-check/:mint`    | `{ type: "transaction", transaction, message }`, plus additive `attribution`, `attributionUrl`, and `receipt` fields |
| GET     | `/icon.svg`                          | The action icon (flat, no gradient)                                                                                  |

Every JSON body carries `attribution: "Data by CoinGecko"` and
`attributionUrl: "https://www.coingecko.com"`; every Actions payload embeds `Data by CoinGecko`
in its description, and the memo text ends with it.

Errors share one shape, `{ "message": "...", "error": { "code": "...", "message": "..." } }`: the
top-level `message` is the Solana Actions `ActionError` field Blink clients display. Statuses:
422 for a bad mint, account or `tradeUsd`; 400/413 for an unreadable or oversized body; 404 for an
unknown mint or route; 429/502 when CoinGecko or the Solana RPC cannot answer.

## Quickstart

```powershell
pnpm run setup    # install workspace dependencies
pnpm run build    # compile packages/core, then apps/api and apps/web
pnpm run dev      # terminal 1: apps/api on APP_PORT=3001 (fixture mode keeps working with no key)
```

Then serve the web console with `pnpm --filter @geckopulse/web dev` at
`http://localhost:5173` (or `http://127.0.0.1:5173`); it calls `VITE_API_BASE_URL`
(default `http://localhost:3001`) directly over CORS. If you run the API on a non-default `APP_PORT`, also export
`VITE_API_BASE_URL=http://localhost:<port>` (or set it in `apps/web/.env`) before the web dev
command — Vite does not read the repo-root `.env`.

Live mode needs a real key:

```powershell
Copy-Item .env.example .env    # then set APP_DATA_MODE=live and APP_COINGECKO_API_KEY=...
pnpm run dev
```

(PowerShell forms above; on POSIX shells use `cp .env.example .env` instead of `Copy-Item`.)

The API's `dev` and `start` scripts load that root `.env` via
`--env-file-if-exists=../../.env`; variables already exported in the shell take precedence. Run
the built server with `pnpm --filter @geckopulse/api start` (after `pnpm run build`).

Verify order matters: run `setup` → `build` → `lint` → `test`. `apps/api` and `apps/web`
resolve `@geckopulse/core` types from `packages/core/dist`, so `lint` and `test` fail until
`build` has run.

## Commands

| Verb     | What it runs                                                 |
| -------- | ------------------------------------------------------------ |
| `setup`  | `pnpm install`                                               |
| `dev`    | `pnpm --filter @geckopulse/api dev` (`tsx watch`)            |
| `test`   | `pnpm -r test` (Vitest, unit + integration)                  |
| `lint`   | `pnpm -r lint`, then `prettier --check .` (`eslint` + `tsc`) |
| `format` | `prettier --write .`                                         |
| `build`  | `pnpm -r build` (`tsc`, dependency order first)              |

## Scoring, in one paragraph

Start at 100 and subtract penalties for each live risk. A live `mintAuthority` costs 45 and a
live `permanentDelegate` costs 40, and having **both** caps the score at 20 and forces
`CRITICAL`. A freeze authority costs 18; a Token-2022 transfer fee costs up to 30 (scaled by
basis points); FDV above 10x market cap costs 18 and above 3x costs 8; top-10 concentration at
50% or more costs 22 and at 30% or more costs 10; pool depth under $25k costs 22 and under
$100k costs 10; a 24 h turnover under 0.2% of market cap costs 6; and the swap impact costs up to
30, rising continuously with estimated slippage. Scores map to `SAFE` (>=75), `CAUTION` (50-74),
`HIGH_RISK` (25-49) and `CRITICAL` (<25), then any `WARNING` signal floors the grade at
`CAUTION` and any `CRITICAL` signal floors it at `HIGH_RISK`.

## Fixtures

`APP_DATA_MODE=fixture` (the default) replays four contrasting recorded Solana markets, so the
console, the tests and the demo are deterministic and offline:

| Symbol  | Shape                                         | At $1,000   |
| ------- | --------------------------------------------- | ----------- |
| `HUSD`  | Deep stablecoin pool, no authorities          | `SAFE`      |
| `GRID`  | Long-tail DePIN mint, thin pool depth         | `CAUTION`   |
| `NOVA`  | 33x FDV overhang, 58% held by ten accounts    | `HIGH_RISK` |
| `AURUM` | Token-2022: mint + freeze + delegate + 9% fee | `CRITICAL`  |

The mints are illustrative recordings, not live markets. Drag `GRID` from $100 to $50,000 and the
slippage meter takes it from `CAUTION` to `HIGH_RISK`.

## Docs

- [docs/adr/001-record-architecture-decisions.md](docs/adr/001-record-architecture-decisions.md) — why decisions live in ADRs.
- [docs/adr/002-server-proxy-and-solana-actions-architecture.md](docs/adr/002-server-proxy-and-solana-actions-architecture.md) — the server-proxy and Actions design.
- [TREE.md](TREE.md) — the annotated file tree.
- [HUMAN_WORK_LIST.md](HUMAN_WORK_LIST.md) — the checks only a human with credentials can do.

Built for the Superteam Earn "long-tail Solana × CoinGecko" hackathon. Market data by CoinGecko.
