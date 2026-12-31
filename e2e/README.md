# e2e

Playwright and TypeScript end-to-end tests for the [Status Network Hub](https://hub.status.network), the wallet extension and [status.app](https://status.app). Tags, projects and the dev servers each project needs are in [`playwright.config.ts`](./playwright.config.ts); page objects and fixtures are under [`src/`](./src).

The default target is this repo's Hub: Playwright builds the Hub's workspace dependencies and starts `next dev` on `http://localhost:3003`, so a run covers the branch you are on. To test a deployed build instead, set `BASE_URL`, which is what stops the local server:

```bash
BASE_URL=https://hub.status.network pnpm test:smoke
```

## Commands

```bash
# first run, from the repo root
pnpm install
cd e2e
pnpm exec playwright install chromium
cp .env.example .env      # WALLET_SEED_PHRASE: a test-only wallet, the address is derived
pnpm setup:metamask       # MetaMask 13.18.1 for the @wallet flows, METAMASK_VERSION overrides
# suites
pnpm test                 # smoke + wallet-flows + anvil, the set CI runs
pnpm test:smoke           # @smoke only: headless, no wallet, no forks
pnpm test:wallet          # @wallet only: MetaMask-driven Hub flows, headed
pnpm test:anvil           # starts the Anvil forks, runs @anvil, stops them
pnpm test:all             # forks up, smoke, wallet, anvil, forks down
pnpm test:ci              # forks up, whole suite with CI=true, forks down
pnpm test:static-export   # build then serve the three static exports
pnpm test:get-static      # deprecated alias for the same config
pnpm test:status-app      # status.app at STATUS_APP_URL, default http://localhost:3001
# forks, and the servers the wallet extension projects need
pnpm anvil:up             # mainnet and Linea forks in Docker
pnpm anvil:down
pnpm setup:wallet         # build the extension against http://localhost:3030
pnpm test:wallet-onboarding  # recovery-phrase grid, no backend needed
pnpm test:wallet-send        # native ETH send against the fork
pnpm test:wallet-swap        # LiFi swap against the fork
# one file, conveniences, hygiene
pnpm exec playwright test tests/hub/pre-deposits/pre-deposits-display.spec.ts
pnpm test:headed   # visible browser
pnpm test:debug    # inspector
pnpm test:ui       # UI mode
pnpm test:report   # last HTML report
pnpm lint
pnpm typecheck
pnpm format
pnpm clean
```

## Tags

`@smoke` runs in the `smoke` project (headless, no wallet), `@wallet` in `wallet-flows` (MetaMask, headed), and `@anvil` in `anvil` (headed, needs the forks). `@wallet-onboarding`, `@wallet-send` and `@wallet-swap` have their own projects, gated by `RUN_WALLET_ONBOARDING` and `RUN_WALLET_E2E`.

Tag every test with exactly one of them. `wallet-flows` greps `/@wallet(?![\w-])/`, so a `@wallet-send` or `@wallet-swap` test stays out of the MetaMask flows.

The `wallet-send` and `wallet-swap` projects open a browser window. Set `E2E_HEADLESS=1` to run them without one.

## status.app

The status.app suite has its own config, [`playwright.status-app.config.ts`](./playwright.status-app.config.ts), and starts no server. Start one yourself and point `STATUS_APP_URL` at it, or at a deployed site:

```bash
pnpm --filter status.app dev:next                      # from the repo root, serves :3001
pnpm test:status-app                                   # in e2e/
STATUS_APP_URL=https://status.app pnpm test:status-app
STATUS_APP_URL=https://status.app SITEMAP_SAMPLE=all pnpm test:status-app
STATUS_APP_URL=https://status.app pnpm test:status-app --project=firefox
```

The suite runs in two projects, `chromium` (Desktop Chrome) and `firefox` (Desktop Firefox), and a plain `pnpm test:status-app` runs both. Pass `--project=firefox` (or `chromium`) to run only one. The first-run steps install Chromium only, so run `pnpm exec playwright install firefox` before you use the `firefox` project. Firefox logs the third-party cookies it rejects (GitHub's `_gh_sess` on avatars, for example) as console errors; the status.app rules in [`src/constants/status-app.ts`](./src/constants/status-app.ts) ignore that message.

The suite reads its settings from the shell, `e2e/.env.local` or `e2e/.env`, in that order of precedence; `.env.example` lists them. Every test is read-only: it opens forms and dialogs but never submits them.

Against localhost only uncaught page errors fail a test, because `next dev` logs React warnings that production strips; set `E2E_STRICT_CONSOLE=1` for a local production build. The sitemap test runs in `chromium` only, because it calls the site without a browser, and it sends `E2E_BOT_USER_AGENT` on each entry so the crawl can be picked out in the CDN logs. It checks 30 entries unless `SITEMAP_SAMPLE` says otherwise; the daily workflow sets `all`, and 30 on pull requests. Each worker keeps the `immutable` files under `/_next/static/` in memory after their first download, so later page loads do not request them again. The `/insights` test skips on localhost: Hasura only answers CORS for the status.app origins.

The download tests never call github.com. They read the redirect location that `/api/download/*` returns without following it, look up that release through the GitHub REST API (`api.github.com`), and check that the release is not a draft and that the location is one of its uploaded assets. `GITHUB_TOKEN` is optional locally: when it is set, the lookups are authenticated, and when it is unset they are anonymous, which the API limits to 60 requests an hour per IP. With the GitHub CLI you can pass your own token:

```bash
GITHUB_TOKEN=$(gh auth token) STATUS_APP_URL=https://status.app pnpm test:status-app tests/status-app/downloads.spec.ts
```

[`e2e-daily.yml`](../.github/workflows/e2e-daily.yml) runs the suite every day at 05:17 UTC against production (https://status.app) only, in Chromium and Firefox. That makes two jobs, `status.app (production, chromium)` and `status.app (production, firefox)`. Staging (https://dev.status.app) is out of the matrix because it answers 526 on every page, so its jobs failed every night and hid real failures; to bring it back, add a `staging` environment and its URL to the workflow matrix. Each job installs the `e2e` workspace without install scripts (`--ignore-scripts`) and only its own browser with `playwright install --only-shell`, runs `pnpm test:status-app --project=<browser>` and uploads `e2e/test-results/` as an artifact named `e2e-daily-status-app-<environment>-<browser>`. A job times out after 10 minutes. A failure opens or comments on the issue labelled `e2e-daily`, and the next green run closes it. Same-origin requests carry an `x-e2e-bypass` header set from the `E2E_BYPASS_TOKEN` secret, so Cloudflare can skip its bot checks for the run. `E2E_BYPASS_TOKEN` is optional: when it is unset, the header is not sent. The workflow sets `GITHUB_TOKEN` from its own token, so the download tests check release assets through the GitHub API authenticated, since GitHub answers anonymous github.com traffic with 504s when it is under load.

Before the first test, [`global-setup.sites.ts`](./global-setup.sites.ts) requests each deployed base URL of the selected projects up to three times, 10 seconds each, with the `x-e2e-bypass` header for the status.app origin when `E2E_BYPASS_TOKEN` is set. If a site sends no response at all, the run stops there with one error instead of every test waiting out its navigation timeout. Any HTTP status counts as an answer, and local targets are skipped. The static-export suite uses the same setup, and the Hub suite runs the check from [`global-setup.ts`](./global-setup.ts) when `BASE_URL` is deployed.

[`dependabot.yml`](../.github/dependabot.yml) checks every day and opens a PR when a new Playwright release is at least 3 days old, so the suite follows Playwright's browser builds. [`playwright-reviewers.yml`](../.github/workflows/playwright-reviewers.yml) then requests reviews from the logins in its `REVIEWERS` variable, so they get notified. It runs on `pull_request` when a PR is opened or reopened; Dependabot runs get a read-only token, and the job's `permissions` raise it so it can request reviews. The daily workflow also runs on any pull request that touches `e2e/package.json`, `.node-version` or `e2e-daily.yml`, so an upgrade PR is tested against production before you merge it by hand. The report job skips pull request runs, and each ref gets its own concurrency group, so a PR run does not queue behind the daily run. A new push to a pull request cancels its run in progress; scheduled and manual runs are never cancelled. Dependabot PRs only read Dependabot secrets, so once `E2E_BYPASS_TOKEN` exists, add it there too.

## CI

[`e2e.yml`](../.github/workflows/e2e.yml) runs the Hub suite and [`e2e-wallet.yml`](../.github/workflows/e2e-wallet.yml) runs the wallet extension suite (`wallet-send` and `wallet-swap`), on pull requests and on pushes to `develop`. Neither runs on `master`, which only receives commits `develop` has tested. Each one starts only when the change matches its `paths` list: the app, its workspace dependencies, the root configuration, and `e2e/` without the files of the other suites. Markdown and `vercel.json` never start them. A new push to a pull request cancels the run still in progress for it. To run one by hand, use `gh workflow run e2e.yml --ref <branch>`.

Each job installs only the workspaces its suite needs, without their install scripts, and builds the packages with `vite build` alone, without type declarations. `HUB_DEPS_BUILT=1` tells Playwright to skip its own build of the Hub's dependencies. The Anvil forks and the browser download run as background steps while the packages build, and a failure in one of them fails the job at the wait step before the tests. The Hub job times out after 15 minutes and the wallet job after 10. The wallet run passes `--max-failures=2`, so it stops after two tests fail all their retries. The wallet job forks mainnet from the `E2E_MAINNET_FORK_URL` secret when it is set, and from `https://ethereum-rpc.publicnode.com` otherwise.

## Anvil forks

The `@anvil` fixture redirects the Hub's JSON-RPC to the forks. The Hub sends wallet RPC to `${NEXT_PUBLIC_STATUS_API_URL}/api/trpc/rpc.proxy?chainId=N`, so the `webServer` points that variable at a non-localhost host (the fixture skips `localhost` on purpose) and redirects by `chainId`. `HUB_STATUS_API_URL` overrides the host.

Before its first test, the fixture funds the wallet and runs [`build-connected-profile.ts`](./src/fixtures/hub/build-connected-profile.ts), which imports the seed into MetaMask and connects it to the Hub through the real UI. It runs in its own process, so the seed phrase stays out of the report and the traces. The fixture then snapshots both forks, with the Hub's reads already cached in them. Each test reverts the forks to that snapshot, starts Chromium on a fresh copy of the profile and unlocks MetaMask with `WALLET_PASSWORD`.

The fixture also patches the unpacked extension: [`stx-patcher.ts`](./src/helpers/stx-patcher.ts) turns off Smart Transactions and MetaMask's "Basic functionality". The wallet then reads its balances from the forks only and has one account, whatever the seed. Token detection has to stay off: it reads every known token in one call, and Anvil accepts no write until it has fetched them all from the public RPC.

MetaMask tests run headed. Set `E2E_HEADLESS=1` to run them without a window.

The wallet extension projects start `apps/api` on 3030 plus a path-forwarding `rpc-router` on 8548 instead.
