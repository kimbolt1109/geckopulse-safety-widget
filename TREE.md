# TREE.md — annotated file tree

Verify order: `setup` → `build` → `lint` → `test` (`apps/api` and `apps/web` resolve
`@geckopulse/core` types from `packages/core/dist`).
Generated artifacts are omitted: `node_modules/`, per-package `dist/`, and `coverage/`.
`pnpm-lock.yaml` is generated but committed, so it is listed without annotation.

```
geckopulse-safety-widget/
├── .env.example                          # every env var the code reads, one comment per var
├── .gitignore                            # ignores .env, .env.local, node_modules/, dist/, coverage/
├── .prettierignore                       # keeps prettier off generated files
├── .prettierrc.json                      # the only prettier config; packages discover it upward
├── HUMAN_WORK_LIST.md                    # credentialed checks: live key, dial.to, hosting, video, submission
├── README.md                             # summary, architecture, quickstart, six commands, CoinGecko credit
├── TREE.md                               # this annotated tree
├── eslint.config.js                      # the only ESLint flat config: CJS globals for *.js, react-hooks for apps/web
├── package.json                          # root: private, all devDependencies, the six standard scripts
├── pnpm-lock.yaml
├── pnpm-workspace.yaml                   # workspace globs, the parse5 pin, allowed build scripts
├── tsconfig.base.json                    # shared strict compiler flags every package tsconfig extends
├── apps/
│   ├── api/
│   │   ├── package.json                  # @geckopulse/api; express, @solana/web3.js, @geckopulse/core
│   │   ├── tsconfig.build.json           # emit config: extends ./tsconfig.json so tsc-alias sees @/, outDir dist
│   │   ├── tsconfig.json                 # type-check config: extends base, @/ -> src/, includes tests/
│   │   ├── vitest.config.ts              # resolves the @/ alias for vitest (matches tsconfig paths)
│   │   ├── src/
│   │   │   ├── app.ts                    # composition root: createApp(config, ports?) + CORS + JSON errors
│   │   │   ├── config.test.ts            # loadConfig unit tests: live needs a key, fixture does not
│   │   │   ├── config.ts                 # loadConfig(): the only module that reads process.env
│   │   │   ├── index.ts                  # entrypoint: loads config once, configures the logger, listens
│   │   │   ├── api/
│   │   │   │   └── routes/
│   │   │   │       ├── actions.ts        # actions.json, CORS preflight, Actions v2 GET/POST, headers
│   │   │   │       ├── health.ts         # GET /health -> status, mode, CoinGecko attribution
│   │   │   │       ├── icon.ts           # GET /icon.svg: the flat action icon
│   │   │   │       └── safety.ts         # GET /api/v1/tokens and /api/v1/safety/:mint
│   │   │   ├── domain/
│   │   │   │   ├── presetMints.ts        # the four curated mints: one source for both fixture adapters
│   │   │   │   └── safetyService.ts      # MarketDataPort + SolanaInspectorPort + SafetyService + tradeUsd parsing
│   │   │   ├── infrastructure/
│   │   │   │   ├── coingeckoClient.test.ts      # demo/pro host + header switch, 429 backoff, 404, TTL cache (mocked fetch)
│   │   │   │   ├── coingeckoClient.ts    # real CoinGecko v3: demo/pro hosts, 429 backoff, 60 s TTL cache
│   │   │   │   ├── fixtureCoingeckoClient.ts   # recorded markets for the four preset mints
│   │   │   │   ├── fixtureSolanaInspector.ts    # recorded SPL/Token-2022 mint accounts
│   │   │   │   ├── solanaRpcInspector.test.ts   # parses real jsonParsed Token-2022/SPL mint shapes (mocked Connection)
│   │   │   │   └── solanaRpcInspector.ts # real @solana/web3.js: parsed mint, largest accounts, memo tx
│   │   │   └── lib/
│   │   │       ├── errors.ts             # AppError root + Config/Validation/NotFound/Upstream subclasses
│   │   │       ├── logger.ts             # structured one-line JSON logger, configured once
│   │   │       └── solanaReceipt.ts       # @solana/web3.js Memo v2 transaction -> base64 (shared by both inspectors)
│   │   └── tests/
│   │       └── integration/
│   │           └── api.test.ts           # boots createApp() with fixture ports; HTTP, Actions, and repo compliance
│   └── web/
│       ├── index.html                    # Vite entry document
│       ├── package.json                  # @geckopulse/web; react, react-dom, type-only @geckopulse/core
│       ├── tsconfig.json                 # strict DOM config: @/ -> src/, noUnusedLocals
│       ├── tsconfig.node.json            # type-checks vite.config.ts in a Node context
│       ├── vite.config.ts                # react plugin, @/ alias, jsdom test setup
│       └── src/
│           ├── App.tsx                   # shell: console panel + footer credit
│           ├── config.ts                 # loadConfig(): reads only VITE_API_BASE_URL
│           ├── main.tsx                  # React 19 root under StrictMode
│           ├── styles.css                # high-contrast safety-terminal look: hairlines, tabular numbers, no neon
│           ├── vite-env.d.ts             # Vite client types
│           ├── features/
│           │   ├── attribution/
│           │   │   ├── CoinGeckoBadge.test.tsx  # asserts the visible, linked "Data by CoinGecko" badge
│           │   │   └── CoinGeckoBadge.tsx       # the mandatory attribution link
│           │   └── token-audit/
│           │       ├── TokenAuditPanel.test.tsx  # grade, Token-2022 badges, trade-size recalculation, copy
│           │       ├── TokenAuditPanel.tsx       # the pre-swap console: tokens, mint input, size, verdict, Blink
│           │       └── useTokenAudit.ts          # fetches tokens + /api/v1/safety with abort, debounce, states
│           └── test/
│               └── setup.ts              # jest-dom matchers + Testing Library cleanup
├── docs/
│   └── adr/
│       ├── 001-record-architecture-decisions.md              # decisions are recorded as ADRs
│       └── 002-server-proxy-and-solana-actions-architecture.md # key stays server-side; Memo v2 receipts
└── packages/
    └── core/
        ├── package.json                  # @geckopulse/core v0.1.0; main/types point at dist/
        ├── tsconfig.build.json           # emit config: outDir dist, rootDir src, declarations, no tests
        ├── tsconfig.json                 # type-check config extending ../../tsconfig.base.json
        └── src/
            ├── blinkBuilder.test.ts      # Actions v2 GET schema, memo text, POST receipt shape
            ├── blinkBuilder.ts           # pure Actions metadata + memo + receipt builders
            ├── index.ts                  # the package's ONLY barrel: the whole public API surface
            ├── models.ts                 # grades, signals, market/mint snapshots, reports, Actions payloads
            ├── riskScorer.test.ts        # CRITICAL cap, monotone slippage, FDV overhang, mint validation
            └── riskScorer.ts             # validateSolanaMint + estimateSwapImpact + assessTokenRisk
```
