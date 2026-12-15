# Demo script — GeckoPulse Mini (Consumer Apps)

Target length: 2–3 minutes. Record browser + terminal side by side at 1440×900 or larger.
Keep the visible **Data by CoinGecko** badge in frame throughout. Do not claim live data:
the default demo is recorded fixture data (see fallback narration).

## Setup (before recording, not on camera)

```powershell
pnpm run setup
pnpm run build
pnpm run dev   # terminal 1: API on http://localhost:3001 (fixture mode, no key)
pnpm --filter @geckopulse/web dev   # terminal 2: console on http://localhost:5173
```

PowerShell forms above (run the two `dev` commands in separate terminals, as labelled). On
POSIX shells the same commands work unchanged; use bare `curl ...` there instead of
`curl.exe` in the shot list below.

Open <http://localhost:5173> and pre-select `GRID` at $1,000 so the first frame is a verdict.

## Shot list

| Time      | On screen                                              | Say / do                                                                                            |
| --------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 0:00–0:10 | Console verdict for `GRID`: `CAUTION`, score, slippage | "This grades a Solana token before you sign — paste a mint, pick a size, get a tail-risk verdict."  |
| 0:10–0:30 | Drag trade size $1,000 → $50,000                       | Watch slippage and grade move `CAUTION` → `HIGH_RISK`; point at the slippage meter and depth note.  |
| 0:30–0:50 | Click `AURUM`                                          | "Token-2022: mint authority, permanent delegate and a 9% transfer fee — `CRITICAL`, do not sign."   |
| 0:50–1:10 | Scroll signals, flags, FDV/market-cap meter            | Name the penalties behind the score; note `Data by CoinGecko` badge (top and every payload).        |
| 1:10–1:30 | Nova/HUSD presets (quick clicks)                       | Contrast `SAFE` deep stablecoin vs `HIGH_RISK` FDV overhang / holder concentration.                 |
| 1:30–1:50 | Copy Blink URL button                                  | "The same verdict is a Solana Action; signing writes a Memo v2 receipt — no swap, no funds move."   |
| 1:50–2:10 | Terminal: `curl.exe -s http://localhost:3001/health`   | Show `attribution: "Data by CoinGecko"`, fixture mode, and the recorded-fixture honesty line below. |
| 2:10–2:30 | Back to console, `NOVA` at $1,000                      | Close: "GitHub repo, this console, and the Blink receipt check are linked in the submission."       |

## Fallback narration (live API unavailable or no key)

Say exactly this on camera — it is true in fixture mode:

> "This demo runs in fixture mode against recorded market data, so it works offline with no
> key. The same parsers were re-verified keyless against CoinGecko's public contract,
> markets and GeckoTerminal hosts on 2026-12-09 with no shape change. Keyed demo/pro live
> mode needs a CoinGecko Analyst/Demo key and is unverified until a human runs it — the
> steps are in `HUMAN_WORK_LIST.md` section 1 and `SUBMISSION.md`."

If the recorded video must show live mode, a human first completes `SUBMISSION.md` steps
1–3 (Analyst registration, `.env` with `APP_DATA_MODE=live`), re-runs the smoke curls
there, and only then replaces the fallback line with the live result actually observed.
Never narrate a live result that was not observed.
