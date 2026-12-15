# Human work list

> Wave-12 accuracy sweep (2026-12-09): linked paths / env parity / placeholders / counts
> checked — evidence in workspace `scripts/wave12-accuracy.md`. No new human steps added.

Everything below needs a credential, a wallet, a hosting account, or a recording that this
environment cannot provide. Nothing here is verified yet; each item names the exact command and
the result that closes it.

## 1. Live CoinGecko Demo/Pro API key test (`APP_DATA_MODE=live`)

Live mode has never been exercised against the real CoinGecko API here: no key exists in this
environment, so `apps/api/src/infrastructure/coingeckoClient.ts` is type-checked and reviewed but
its network path is unverified.

1. Get a key: a Demo key from the CoinGecko developer dashboard, or a Pro key if the plan is Pro.
   Never commit it; it goes in `.env` only (`.env` is gitignored).
2. Set in `.env`: `APP_DATA_MODE=live`, `APP_COINGECKO_API_KEY=<key>`,
   `APP_COINGECKO_API_TIER=demo` (or `pro`), and set `APP_SOLANA_RPC_URL` to a **mainnet-beta**
   RPC for this check. CoinGecko only lists mainnet mints and the inspector reads each mint from
   the configured RPC, so on the devnet default every real mint answers
   `404 ... does not exist on the configured Solana RPC`. Reads only; nothing is signed.
3. Run `pnpm run build`, then `pnpm run dev`, then:

   ```powershell
   curl.exe -s http://localhost:3001/health
   # expect: {"status":"ok","mode":"live",...}

   curl.exe -s http://localhost:3001/api/v1/tokens
   # expect: real Solana ecosystem markets with non-empty mints
   # if "tokens" is []: CoinGecko /coins/markets did not return a `platforms.solana` mint per
   # coin (the parser in coingeckoClient.ts listFeaturedTokens relies on it). Fix by resolving
   # each coin's mint from /coins/{id} (`platforms.solana`) or /coins/list?include_platform=true,
   # then cache it; /api/v1/safety/:mint is unaffected because it uses /coins/solana/contract/{mint}.

   curl.exe -s "http://localhost:3001/api/v1/safety/<a real mint>?tradeUsd=1000"
   # expect: 200, real symbol/name/price, spl.tokenProgram "spl-token" or "token-2022"

   curl.exe -s "http://localhost:3001/api/v1/safety/<a real Token-2022 mint with a transfer fee>?tradeUsd=1000"
   # expect: spl.tokenProgram "token-2022", spl.transferFeeConfig.feeBps > 0, TRANSFER_FEE_ACTIVE signal
   ```

   (PowerShell forms above; on POSIX shells use bare `curl ...` with the same URLs.)

4. Confirm the failure mode first: remove `APP_COINGECKO_API_KEY` (PowerShell:
   `Remove-Item Env:APP_COINGECKO_API_KEY`), keep `APP_DATA_MODE=live`, run
   `pnpm run dev`; expect a logged `invalid configuration` mentioning `APP_COINGECKO_API_KEY` and
   exit code 1.
5. Confirm the 429 path by hammering the Demo endpoint past its burst limit and checking the API
   answers `429 upstream_rate_limited` after three attempts rather than hanging. The retry and
   header-switch logic is unit-tested against a mocked `fetch`; this step checks it against the
   real service.
6. Record what changed: the live client prices pool depth as 24 h volume x 0.4 because CoinGecko
   does not publish depth. If the numbers look wrong, the fix is to source depth from
   GeckoTerminal pools, not to tune the ratio silently.

## 2. Devnet Blink verification on `dial.to`

The receipt transaction is built and decoded in tests, but no real Blink client has rendered it.

1. Run the API on a public HTTPS origin (dial.to cannot reach `localhost`). A temporary tunnel is
   enough: `npx localtunnel --port 3001` or `cloudflared tunnel --url http://localhost:3001`.
   Use the default `APP_DATA_MODE=fixture` for this check: the four preset mints are illustrative
   recordings and the receipt needs no RPC. The fixture receipt carries an all-zero placeholder
   `recentBlockhash`, which the Solana Actions spec tells clients to replace; if the wallet
   answers "Blockhash not found", that is a product defect: have the fixture inspector fetch a
   real devnet blockhash, then repeat.
2. Set `VITE_API_BASE_URL` to that origin, run `pnpm --filter @geckopulse/web build`, and copy the
   Blink URL the console produces (it must be the public origin, not `localhost`).
3. Open `https://dial.to/?action=solana-action:<encoded blink url>` with a Devnet wallet, choose a
   trade size, sign, and confirm the transaction lands on Devnet.
4. Check the signature on `https://explorer.solana.com/?cluster=devnet`: it must contain a Memo v2
   instruction whose text starts `GeckoPulse safety receipt` and ends `Data by CoinGecko`, and it
   must **not** contain a token transfer.
5. Confirm the GET payload renders the grade and the four trade-size buttons, and that
   `curl.exe -s http://<origin>/actions.json` from PowerShell (bare `curl ...` on POSIX) lists
   `/api/actions/safety-check/*`.
6. For mainnet, change `X-Blockchain-Ids` in `apps/api/src/api/routes/actions.ts` to
   `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`, point `APP_SOLANA_RPC_URL` at a mainnet endpoint,
   and repeat steps 3-4. That change is a deliberate one-way decision: record it as a new ADR.

## 3. Production hosting deployment

Nothing is deployed. Minimum: one Node 24 host for `apps/api` and one static host for
`apps/web/dist`.

1. Build: run `pnpm run setup`, then `pnpm run build`. Deploy `apps/api/dist` with
   `pnpm --filter @geckopulse/api start` (loads root `.env` if present; host
   environment takes precedence), `packages/core/dist` resolvable through the
   workspace install, and environment:
   `APP_PORT`, `APP_LOG_LEVEL=info`, `APP_DATA_MODE=live`, `APP_COINGECKO_API_KEY` (secret store),
   `APP_COINGECKO_API_TIER`, `APP_SOLANA_RPC_URL` (a paid RPC for production traffic).
2. Serve `apps/web/dist` as static files with `VITE_API_BASE_URL` baked at build time.
3. Put the API behind TLS and a rate limiter; CoinGecko's Demo tier is not sized for open traffic.
4. Smoke test: `/health` returns `mode: "live"`, a real mint audits in under a second (the TTL
   cache is 60 s), and CORS answers a preflight for `/api/actions/*`.
5. Behind a TLS-terminating host, check the Blink payload advertises HTTPS:
   `curl.exe -s https://<host>/api/actions/safety-check/<mint>` from PowerShell piped to
   `Select-String -Pattern '"icon":"[^"]*"' -AllMatches` (POSIX: bare `curl ... | grep -o ...`)
   must start with `https://`. `apps/api/src/api/routes/actions.ts` builds URLs from `req.protocol` and
   `app.ts` sets no `trust proxy`, so a proxy that forwards plain HTTP yields `http://` links. If
   so, add `app.set("trust proxy", 1)` in `createApp` and redeploy.

## 4. Demo video recording

1. Script: paste the thin `GRID` mint, show `CAUTION` at $1,000, drag to $50,000 and show it drop
   to `HIGH_RISK` with 33% slippage; then open `AURUM` and show `CRITICAL` with mint authority,
   permanent delegate, and the 9% transfer fee; then show the Blink receipt on Devnet.
2. Record the browser plus the terminal side by side at 1440x900 or larger.
3. Keep `Data by CoinGecko` visible in every frame; the badge is part of the licence.

## 5. Superteam Earn submission

1. Publish the repo (public) with `README.md`, `TREE.md`, this file, and the ADRs.
2. Link the live demo URL from item 3 and the video from item 4.
3. Attach the Devnet receipt signature from item 2 as proof the Blink works.
4. State clearly which parts are verified: the automated tests (76 passing on 2026-12-09:
   core 18 + api 52 + web 6, including recorded-live parser tests), the fixture demo, and the
   compiled-server smoke test. Keyless live CoinGecko shapes were re-verified on 2026-12-09.
   Keyed live mode, the public Blink, and hosting are unverified until the steps above are done.

## Demo smoke 2026-12-09

- Built-server demo smoke 2026-12-09: fresh build exit 0, built server booted on a scratch port and every documented DEMO_SCRIPT first beat passed in fixture mode (keyless; live/keyed mode still unverified). Evidence: C:\Side projects\hackathon\scripts\wave9-longtail-smoke.md

## Wave 11 .env-file smoke 2026-12-09

- Literal documented `.env`-file start verified in fixture mode with a real temp `.env`
  (scratch `APP_PORT=4841`, removed after): pre-fix `pnpm run dev` ignored `.env` (listened on
  3001/`public` fixture, and stayed fixture under `APP_DATA_MODE=live` with no key); after adding
  `--env-file-if-exists=../../.env` to the api `dev`/`start` scripts it listens on 4841
  (`fixture`/`demo`), `/health` + tokens + GRID safety match the wave9 headlines, and
  live-without-key fails closed. Evidence:
  C:\Side projects\hackathon\scripts\wave11-envfile-smoke.md

- 2026-12-09 wave13-BH: intra-repo markdown anchor audit clean - 0 anchor-bearing links, 0 broken, 0 fixed; evidence C:\Side projects\hackathon\scripts\wave13-anchors.md
- 2026-12-09 wave13-BI: README table of contents added (7 level-2 entries, verified 7/7 anchors OK, 0 broken); evidence C:\Side projects\hackathon\scripts\wave13-toc.md
- 2026-12-09 wave13-BN: DEMO_SCRIPT/SUBMISSION shell forms executed literally in PowerShell 5.1 (scratch port 4951, temp `.env` removed after): bare `curl`/`&&` forms failed pre-fix and are fixed to `curl.exe`/separate-lines forms (cp verified working via alias, now explicit `Copy-Item`); fixed setup+health+safety beat re-executed PASS; evidence C:\Side projects\hackathon\scripts\wave13-ts-shell.md
- 2026-12-09 wave13-BO: HUMAN_WORK_LIST/README shell forms executed literally in PowerShell 5.1 (scratch port 4961, temp `.env` removed after): bare-curl/`&&`/`cp` forms in the live-smoke/deploy/quickstart sections failed pre-fix and are fixed to `curl.exe`/`Copy-Item`/separate-lines forms; fixed setup+health+tokens+safety+actions.json beats re-executed PASS, deploy/tunnel/host-smoke forms syntax-parse clean only (execution deferred to human publish/deploy step); evidence C:\Side projects\hackathon\scripts\wave13-shell2.md

- 2026-12-09 wave13-CE: SUBMISSION criteria mapping rewritten to the public Long Tail A2 bullets (verbatim) + track lens + differentiation vs the published idea lists; evidence C:\Side projects\hackathon\scripts\wave13-criteria03.md
- 2026-12-09 wave14-DX: SUBMISSION steps rehearsed in-order (fixture, scratch port 3101, temp `.env` deleted verified): step 2 install/build/dev/health/tokens PASS; literal `<a real mainnet mint>` curl FAIL (curl exit 3) fixed to a concrete USDC-mint example + GRID-fixture note, terminal-1 label added; steps 1/3-push/4/5/6/7 human-gated deferred (git/gh/deploy lines parse-checked only); evidence C:\Side projects\hackathon\scripts\wave14-dx-rehearsal.md
- 2026-12-09 wave16-I19: web dev host pinned to 127.0.0.1 (wave15-G9 precedent; baseline ::1-only: 127 curl exit 7, localhost 200, post-fix both 200); evidence C:\Side projects\hackathon\scripts\wave16-i19-vitehost2.md
- 2026-12-09 wave16-I3: ND-3 comment-only reconciliation (`packages/core/src/models.ts`: link `type: "transaction"` emitted on every link today; `X-Action-Version` still advertises 2.2) + README POST row additive `attribution`/`attributionUrl`/`receipt` clause; zero behavior change, ND-1/2/4/5 stay flagged undecided; evidence C:\Side projects\hackathon\scripts\wave16-i3-blinkdocs.md
- 2026-12-09 wave16-I16: Long Tail submission-close time aligned to 23:59:59 UTC (seconds precision only, no date change) in SUBMISSION.md (this HUMAN_WORK_LIST.md had no deadline-time hit; pointer only); Analyst tally claim left at minute precision (no seconds stated in research); gate `pnpm run lint` (exit recorded in evidence); evidence C:\Side projects\hackathon\scripts\wave16-i16-235959.md
- 2026-12-09 wave16-I64: README.md deadline token-fixed to 23:59:59 UTC (current claim; this product has no GATE2_REVIEW.md deadline hit); Analyst tally left untouched; gate `pnpm run lint` (exit recorded in evidence); evidence C:\Side projects\hackathon\scripts\wave16-i64-2359b.md
- 2026-12-09 wave16-I61: web test budgets raised per pager Rec-1 (I36 precedent): `testTimeout: 15000` in `apps/web/vite.config.ts` + `configure({ asyncUtilTimeout: 5000 })` (imported from `@testing-library/react`; dom is transitive-only under pnpm) in `apps/web/src/test/setup.ts`; web gate 6/6 twice (slowest tests 7835ms/8451ms in run 2 exceeded the old 5000ms budget); `pnpm run lint` exit 1 solely on pre-existing prettier formatting of this file (untouched files clean); hung tests now fail slower (15s/5s vs 5s/1s); evidence C:\Side projects\hackathon\scripts\wave16-i61-siblingbudgets.md
