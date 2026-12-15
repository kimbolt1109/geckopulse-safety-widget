# SUBMISSION — GeckoPulse Mini

- **Hackathon:** Long Tail (Superteam × CoinGecko) — <https://superteam.fun/earn/hackathon/long-tail/>
- **Track:** Consumer Apps
- **Deadline:** 2026-12-15 23:59:59 UTC
- **Pitch (verified claims only):** pre-swap tail-risk grade (0–100 →
  `SAFE`/`CAUTION`/`HIGH_RISK`/`CRITICAL`) for any Solana mint at a chosen trade size, using
  CoinGecko market data (server-side) and Solana RPC mint permissions, plus a Solana Action
  that records the check as a Memo v2 receipt. Read-only; a Blink never moves funds.
  **Data by CoinGecko** — <https://www.coingecko.com> (visible in UI, README and every
  API/Actions payload).

## Final submission pack (2026-12-15)

Deadline: **2026-12-15 23:59:59 UTC = Wed 2026-12-16 08:59:59 KST**. Listing (track
**Consumer Apps**): <https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data>. The whole plan, order and commands are in the parent folder's
`FINAL_PLAN.md`. Paste these answers into the Earn form (field names are from the listing API):

1. **Public GitHub repository:** `https://github.com/<your-github-user>/geckopulse-safety-widget`
2. **Demo video, up to 3 minutes:** the YouTube/Loom/X link of the uploaded video (an agent-made,
   narrated draft is prepared outside this repo; see `FINAL_PLAN.md`).
3. **Project name and one-line pitch:** GeckoPulse Mini: a plain-language pre-swap safety grade for any Solana token at the size you plan to trade, also shareable as a Blink.
4. **What role does Coingecko API play in your project?** CoinGecko is the market half of every verdict. /coins/solana/contract/{mint} gives price, market cap, FDV and 24h volume, which drive the FDV-overhang and thin-turnover penalties. GeckoTerminal /networks/solana/tokens/{mint} gives pool reserves, which drive the slippage estimate at the chosen trade size. /coins/markets builds the live token list. All calls are server-side (no key in the browser). A keyless public-API mode was verified on 15 Dec 2026 with real BONK, WIF and PYUSD (raw JSON in docs/evidence). 'Data by CoinGecko' is on every screen and in every API and Blink payload.
5. **How does your project use Solana?** Solana RPC reads each mint's permissions: SPL Token vs Token-2022, mint and freeze authority, and Token-2022 extensions such as permanent delegate and transfer fee. These are the largest penalties in the score. getTokenLargestAccounts gives top-10 holder concentration. Every verdict is also a Solana Action (Blink v2): signing writes a Memo v2 receipt of the check on chain. Read-only: nothing is swapped and no funds move.
6. **Team members' X handles:** your own handle (solo entry).
7. **Any feedback on building with Coingecko API? (optional):** The keyless public API made a
   no-key judge path possible. A documented per-minute limit for the public host would help
   builders pace requests.

Screenshots in the README (the listing asks for two to four):

- `docs/screenshots/01-grid-1000-caution.png`
- `docs/screenshots/02-grid-50000-high-risk.png`
- `docs/screenshots/03-aurum-token2022-critical.png`
- `docs/screenshots/04-live-bonk-keyless-coingecko.png`

Corrections on 2026-12-15: the Analyst-key Tally form below is **closed** ("Hackathon API
registration is now closed", fetched 2026-12-15). Do not wait for it; a key is optional. A free
CoinGecko Demo key is the fallback, and the keyless `public` tier needs none.

## Criteria mapping

Criteria are public: each Long Tail track listing publishes the same five
unweighted bullets plus a track-specific lens (fetched 2026-12-09; full rubric
in workspace `scripts/research-judges-03-04.md`, section A2). The mapping below
uses the published wording. `[U]` remains only for the exact FAQ answers, which
a human must still confirm while logged in on Superteam Earn.

**Track lens (verbatim):** "could someone new to crypto use it without help?"

| Criterion (published wording)                                                         | Evidence in this repo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Usefulness** ("Would someone use it next week?")                                    | A trader about to sign a swap pastes a mint, picks a trade size, and gets a plain-language 0-100 tail-risk grade (`SAFE`/`CAUTION`/`HIGH_RISK`/`CRITICAL`) before signing - verdict first, signals second (README, "For judges" and "Scoring, in one paragraph"). Wave-9 built-server fixture beats: `GRID` at $1,000 -> `CAUTION` (score 50), at $50,000 -> `HIGH_RISK` (score 40).                                                                                                                                                                             |
| **Coingecko data at work** ("the data drives the product, and it's used well")        | CoinGecko market facts (price, market cap, FDV, volume/turnover, holder-concentration inputs) are proxied server-side only (`apps/api` `coingeckoClient.ts` / recorded fixtures); the browser reads only `VITE_API_BASE_URL`, so no key reaches the client, and every JSON and Actions payload carries `Data by CoinGecko`. Keyless live shapes (contract, markets, GeckoTerminal) were re-verified 2026-12-09 and matched the parsers; keyed live mode is unverified - needs a CoinGecko Analyst/Demo key (human step 2 below, `HUMAN_WORK_LIST.md` section 1). |
| **Execution** ("a judge can run it from the README")                                  | README run path needs no key: `pnpm run setup` -> `pnpm run build` -> `pnpm run dev` plus the web console, in deterministic fixture mode. 76 tests (core 18 + api 52, including 3 recorded-live-parser tests, + web 6) with build/lint/test exit 0 on 2026-12-09 (coordinator-verified). Wave-9 built-server smoke passed every documented DEMO_SCRIPT first beat (evidence: workspace `scripts/wave9-longtail-smoke.md`).                                                                                                                                       |
| **Solana integration** (onchain data, wallets, payments, programs, Actions or Blinks) | Solana RPC supplies the SPL/Token-2022 mint permissions that decide the score (mint/freeze authority, permanent delegate, transfer fee; `solanaRpcInspector.ts`), and the same verdict is exposed as a Solana Action/Blink safety check (`GET /actions.json`, `GET`/`POST /api/actions/safety-check/:mint`) that records a Memo v2 receipt. Read-only: a Blink never moves funds. A public Devnet Blink receipt is unverified until a human runs `HUMAN_WORK_LIST.md` section 2 - no signature is claimed here.                                                  |
| **Design and demo** (clear UX, clear 3-minute story)                                  | React console leads with the traffic-light grade, then the scored signals in plain language; `docs/DEMO_SCRIPT.md` is a 2-3 minute shot list (drag `GRID` $1,000 -> $50,000, open `AURUM`, Blink beat) with the `Data by CoinGecko` badge visible throughout.                                                                                                                                                                                                                                                                                                    |

### Differentiation - Consumer idea #1 is nearly this concept

The listing's first suggested Consumer idea (research section A5.1) is "Paste a
Solana token address... get liquidity, pool age, mint and freeze authority,
holder concentration and recent sell pressure, in plain language, before you
buy." GeckoPulse covers the plain-language pre-buy verdict and adds four layers
the suggested idea does not include, each traceable in this repo:

- **Token-2022 extension detection:** the RPC inspector reads the raw extension
  list plus permanent-delegate and transfer-fee config (`solanaRpcInspector.ts`);
  the scorer charges a live permanent delegate 40 points (live mint authority
  plus delegate together cap the score at 20 / `CRITICAL`) and scales a
  Token-2022 transfer fee up to 30 points (`riskScorer.ts`). Wave-9 fixture
  `AURUM`: extensions `["transfer-fee", "permanent-delegate", "mint-close-authority"]`,
  `CRITICAL` score 0, 9% transfer fee (900 bps in `fixtureSolanaInspector.ts`).
- **Blink safety-check Actions:** the verdict is also a Solana Action that
  writes the check on-chain as a Memo v2 receipt (`/actions.json` verified in
  wave 9), so the check becomes a shareable, timestamped artifact - still
  read-only, funds never move.
- **FDV/market-cap analysis:** FDV above 10x market cap costs 18 (`FDV_OVERHANG`),
  above 3x costs 8 (`FDV_CAUTION`), and an unpublished FDV/market cap is scored
  as unknown (-6, `FDV_DATA_UNAVAILABLE`), never as "no overhang" (`riskScorer.ts`).
- **Depth/slippage simulation at the chosen size:** `estimateSwapImpact(tradeUsd, liquidityUsd)`
  converts pool depth into estimated slippage (up to -30 points); wave-9 `GRID`
  goes from 200 bps / `CAUTION` at $1,000 to 3378 bps / `HIGH_RISK` / `FRAGILE`
  at $50,000.

Honest limits: pool-age and recent-sell-pressure signals from the idea list are
not claimed beyond the scored turnover, concentration and impact signals in the
README scoring paragraph; and this is not the Builder Kit wallet recipe - there
is no wallet interface, only a grader plus its Blink receipt.

## Required links checklist (human completes in order)

- [ ] Public GitHub repo URL: ________________________________________
- [ ] Live demo URL (deployed API + web, TLS): _________________________
- [ ] Demo video URL (unlisted/public), recorded from `docs/DEMO_SCRIPT.md`: _________________________
- [ ] (Optional, only if actually done) Devnet Blink receipt signature: _________________________
- [ ] CoinGecko Analyst/Demo key registered (step 1) — never paste the key anywhere public.

## Human steps (ordered, exact commands)

1. **(Closed as of 2026-12-15, skip; see "Final submission pack" above.) Register for the free CoinGecko Analyst key (human-only form):**
   <https://tally.so/r/4arjxO> — registration is a web form; no agent can submit it.
   (Fallback if the form is gone: create a Demo key at <https://www.coingecko.com/en/api>.)
2. **Configure live mode locally (optional; fixture mode needs nothing):**

   ```powershell
   pnpm install --frozen-lockfile   # fresh clone first (or: pnpm run setup)
   Copy-Item .env.example .env
   # edit .env: APP_DATA_MODE=live, APP_COINGECKO_API_KEY=<key>,
   # APP_COINGECKO_API_TIER=demo|pro (or "public" for the keyless host),
   # APP_SOLANA_CLUSTER=mainnet-beta, APP_SOLANA_RPC_URL=<mainnet-beta RPC>
   pnpm run build
   pnpm run dev   # terminal 1 (keep running; run the curls below in terminal 2)
   curl.exe -s http://localhost:3001/health
   curl.exe -s http://localhost:3001/api/v1/tokens
   curl.exe -s "http://localhost:3001/api/v1/safety/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v?tradeUsd=1000"   # live mode example (USDC mainnet mint); in fixture mode use the preset GRID mint Hu25TGnrKfGEtpwDqZdZp75cHyPDpwDrYahoqyTCZLWg
   ```

   (PowerShell forms above; on POSIX shells use `cp .env.example .env` and bare
   `curl ...`.) Full live checklist (incl. the missing-key fail-fast check and 429 behaviour):
   `HUMAN_WORK_LIST.md` section 1. Keyed live mode is **unverified — needs CoinGecko
   Analyst key** until step 2 is actually run; keyless public shapes were re-verified
   2026-12-09 (contract, markets, GeckoTerminal all matched the parsers).

3. **Publish the repo:** from this directory run `git init`, then `git add .`,
   then confirm `git grep -nE "CG-[A-Za-z0-9]{10,}"` prints nothing and `.env` is ignored
   (`git check-ignore .env`), commit, and `gh repo create geckopulse-safety-widget --public --source . --push`.
4. **Deploy (see `HUMAN_WORK_LIST.md` section 3):** one Node host for `apps/api/dist`
   (`pnpm --filter @geckopulse/api start`, which loads the root `.env` if present via
   `--env-file-if-exists=../../.env`; `APP_*` from `.env.example` in the host dashboard take
   precedence) and one static
   host for `apps/web/dist` built with `VITE_API_BASE_URL=<api origin>`; set
   `APP_PUBLIC_BASE_URL=https://<api origin>` so Blink URLs are HTTPS. Smoke-test `/health`
   returns `"mode":"live"` (or honestly keep `fixture` for the public demo link).
5. **Record the video** from `docs/DEMO_SCRIPT.md` (2–3 min, badge visible, fixture honesty
   line unless live mode was genuinely observed in step 2), upload unlisted/public, copy URL.
6. **Optional Blink proof:** follow `HUMAN_WORK_LIST.md` section 2 (public HTTPS origin,
   dial.to on devnet) only if you want the on-chain receipt link; unverified until done.
7. **Submit on Superteam Earn** before 2026-12-15 23:59:59 UTC: listing URL above, track
   **Consumer Apps**, repo + demo + video links, pitch text from this file. Confirm the
   exact FAQ answers while logged in (`[U]` - criteria are public, see Criteria mapping
   above).
