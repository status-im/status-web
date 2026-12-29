# e2e

Rules for agents working in `e2e/`. The root [AGENTS.md](../AGENTS.md) applies too. These are Playwright tests for the Hub, the wallet extension and status.app. The Hub suites run against this repo's Hub on port 3003 unless `BASE_URL` points elsewhere; the status.app suite runs against `STATUS_APP_URL` and never starts a server.

## Commands

- `pnpm test` runs the suite CI runs: smoke, wallet-flows and anvil.
- `pnpm test:smoke` runs `@smoke` only: no wallet, no forks, and it still starts the local Hub.
- `pnpm test:wallet` needs the MetaMask extension from `pnpm setup:metamask` and a seed in `.env`.
- `pnpm test:anvil`, `pnpm test:all` and `pnpm test:ci` start the Docker forks and stop them afterwards.
- `pnpm test:status-app` runs `@status-app` from `playwright.status-app.config.ts` against `STATUS_APP_URL` (default `http://localhost:3001`). Start the app first.
- `pnpm anvil:up` and `pnpm anvil:down` are for when you call `playwright test` yourself against `@anvil`.
- `pnpm test:wallet-send` and `pnpm test:wallet-swap` need `pnpm setup:wallet` and a running `apps/api`. `pnpm test:wallet-onboarding` runs `setup:wallet` itself and needs no backend. Keep all three opt-in; do not add them to `pnpm test`.

## Rules

- Put a test-only wallet in `WALLET_SEED_PHRASE`. The address is derived from the seed, and a real seed in a repo file is a leak.
- Tag every test with exactly one of `@smoke`, `@wallet`, `@anvil`, `@wallet-onboarding`, `@wallet-send`, `@wallet-swap`, `@status-app`. Projects select on those tags, so an untagged test never runs.
- Do not tag a MetaMask Hub flow `@wallet-send` or `@wallet-swap`. The `wallet-flows` project greps `/@wallet(?![\w-])/` and will pick it up.
- The status.app suite runs daily against production. Keep it read-only: open forms and dialogs, never submit them, and call `/api/download/*` only with `E2E_BOT_USER_AGENT` so Umami does not count a download.
- Assert on structure, not on copy that editors change (post titles, job names, headline text).
- Check GitHub releases through `@helpers/github-releases`, never with requests to github.com: GitHub answers anonymous traffic there with 504s when it is under load.
- A known site bug that logs a console error goes in `src/constants/status-app.ts` with a comment saying what is broken. Delete the entry when the bug is fixed.

## Caveats

- The global setups abort the run when a deployed target sends no response. Do not turn that into a status check: tests report a 5xx themselves. Keep `src/helpers/target-check.ts` in step with the copy in logos-web.
- The `@anvil` fixture redirects RPC by the `?chainId=` query parameter and skips `localhost` on purpose, so the Hub has to point `NEXT_PUBLIC_STATUS_API_URL` at a non-localhost host.
- `evm_revert` drops what Anvil fetched since the snapshot, and MetaMask caches the block number at startup. Snapshot after shared reads; revert before MetaMask starts.
- The default fork URLs are pruning nodes. SNT funding reads historical state, so point `MAINNET_FORK_URL` at an archive provider or those tests fail with historical-state errors.
- Wallet extension tests drive the tab the extension opens on launch: a page behind it renders one frame per second. They start locked, so expect the password prompt.
- Put local values in `.env` or `.env.local`, both gitignored. `.env.example` documents names only; never put a value in it.

## Docs

- [README.md](README.md): setup and the full command list.
- [playwright.config.ts](playwright.config.ts): projects, tags, and the servers each project starts.
- [playwright.status-app.config.ts](playwright.status-app.config.ts): the status.app suite.
