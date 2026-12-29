# Deployment

How status-web gets built and shipped: the Jenkins pipelines in [`ci/`](../ci), Vercel deploys and previews, browser extension releases, and why nothing is published to npm right now.

## Jenkins

Two of the three pipelines take the app name as a build parameter, so one file serves several Jenkins jobs. `master` is what they treat as production; every other branch is development.

### ci/Jenkinsfile

Builds the `connector` and `wallet` extensions with Turbo, zips the Chrome build output (`.output/chrome-mv3` for the wallet, `build/chrome-mv3-prod` for the connector), and archives the ZIP. Branch builds also upload it with `s5cmd`; PR builds use the Jenkins archive because the shared library has no PR bucket mapping for this repo. Nothing is submitted to a store. The pipeline skips itself unless something under the selected app or its shared packages changed, or `FORCE_BUILD` is set.

### ci/website.Jenkinsfile

Builds `hub`, `status.network` or `get.status.app` as a static export and publishes its `out/` directory to a `deploy-*` branch with `ghp-import`, which GitHub Pages serves on the matching domain.

| `APP_NAME`       | Branch (master)                | Branch (otherwise)              | Domain (master)    | Domain (otherwise)     |
| ---------------- | ------------------------------ | ------------------------------- | ------------------ | ---------------------- |
| `hub`            | `deploy-hub-main`              | `deploy-hub-develop`            | hub.status.network | dev-hub.status.network |
| `status.network` | `deploy-status-network-main`   | `deploy-status-network-develop` | status.network     | dev.status.network     |
| `get.status.app` | `deploy-get-status-app-master` | `deploy-get-status-app-develop` | get.status.app     | dev-get.status.app     |

The `status.network` job also checks out the `legal-external` submodule and passes the Ghost API URL and key, which come from the `status-network-ghost-api-key` Jenkins credential.

### ci/docker.Jenkinsfile

Builds the `apps/status.app` image from [`Dockerfile`](../apps/status.app/Dockerfile) and pushes it to Harbor as `status-web/status-app`, tagged with the short commit SHA plus `deploy-master` or `deploy-develop`. The image is the self-hosted option for status.app; the public site is also on Vercel. See [`apps/status.app/docs/self-hosting.md`](../apps/status.app/docs/self-hosting.md).

## Vercel

`develop` and `master` deploy through Vercel's Git integration; `master` is production. Each project has "[Skip unaffected projects](https://vercel.com/docs/monorepos#skipping-unaffected-projects)" turned on in its dashboard, so Vercel builds a project only when its workspace or one of its workspace dependencies changed. Vercel compares the whole push, so a `develop` to `master` release builds every project the release touches.

Files outside a workspace (the root `README.md` and `AGENTS.md`, `docs/`, `.github/`, `turbo.json`) and lockfile changes that reach an app rebuild every project, so docs-sync and Playwright Dependabot merges rebuild everything. Docs inside an app count as that app's code. Changes only under `e2e/` build nothing.

[`get.status.app`](../apps/get.status.app/vercel.json) has Skip unaffected projects turned off, deploys only from `master` (`"**": false, "master": true`) and builds on every `master` push. It reads status.app source and assets through filesystem aliases, which the workspace dependency graph cannot see. [`hub`](../apps/hub/vercel.json) disables Vercel Git deploys on all branches because Jenkins deploys it.

Previews skip `docs/**` branches and Dependabot's Playwright branches (`dependabot/npm_and_yarn/playwright-*`) through `git.deploymentEnabled`. Add the `-no-deploy` suffix to opt another branch out of previews. Feature branches that merge `develop` get previews for every project the merged commits touch.

There is no ignore step. Keep the Ignored Build Step empty in each project's dashboard, and don't add `ignoreCommand` to a `vercel.json`: it overrides the dashboard setting, and a command that exits 0 cancels the build even when Skip unaffected projects would build it.

Vercel serves [`status.network`](../apps/status.network/vercel.json) and `get.status.app` as plain static sites. Their `vercel.json` files set `framework` to `null`, `outputDirectory` to `out` and `cleanUrls` to `true`, so Vercel serves the `out/` directory after `postbuild` has run (sitemaps from `next-sitemap`, which writes into `out/`, and the stripped default locale prefix). The default locale then uses the same URLs as the Jenkins static exports.

The static export has no server, so the legacy Status Network blog redirects to status.app live in `apps/status.network/vercel.json`, and Vercel serves them as HTTP 301 responses. `apps/status.network/next.config.ts` imports the same list so the Next.js development server serves them too.

The status.app Vercel install uses the same workspace filter as the Dockerfile, so it installs only status.app and its workspace dependencies instead of every workspace in the repo (including `apps/wallet` and its `wxt prepare` postinstall). [`apps/status.app/vercel.ts`](../apps/status.app/vercel.ts) sets the install command to:

```sh
pnpm install --dir ../../ --frozen-lockfile --filter status.app...
```

The root package's devDependencies (`turbo`, `husky`) are still installed, so the build command (`turbo run build --cwd ../../ --filter=./apps/status.app...`) and the root `prepare` script keep working.

[`apps/status.app/vercel.ts`](../apps/status.app/vercel.ts) also enables Fluid Compute (`"fluid": true`) and sets `maxDuration` to 15 seconds for every function under `src/app/**/*`. Together with the 3-second timeout on regular Ghost requests, this limits how long status.app functions run while Ghost is down.

Pull requests from forks go through Vercel's [Git Fork Protection](https://vercel.com/docs/git/vercel-for-github#deployment-authorizations-for-forks), which is on for every project. Vercel holds the deployments and comments an authorization link on the pull request. A member of the Vercel team opens that link to build the previews. Read the pull request's code before you authorize it, because the build can read the project's preview environment variables. `hub` gets no preview, since its Git deploys are off.

## Playwright upgrade reviewers

Dependabot opens the daily Playwright upgrade PRs but no longer supports a `reviewers` option, so [`playwright-reviewers.yml`](../.github/workflows/playwright-reviewers.yml) requests the reviews instead. It runs on `pull_request` when a PR is opened or reopened, and its job only runs for PRs from `dependabot[bot]` on `dependabot/npm_and_yarn/playwright-*` branches. Dependabot `pull_request` runs get a read-only token, so the job raises it with `permissions: pull-requests: write`. It does not use `pull_request_target`, which GitHub blocks on public repositories by default.

The reviewers are the comma-separated GitHub logins in the workflow's `REVIEWERS` env var, currently `JulesFiliot, jinhojang6`. Each login needs access to the repo.

## Extension store releases

The wallet Jenkins job stops at a ZIP. Uploading it to the existing Chrome Web Store item and publishing are manual and belong to the release owner; [`apps/wallet/README.md`](../apps/wallet/README.md#chrome-web-store-release) has the steps.

The connector ships through the Chrome Web Store, and Safari and Firefox need manual `xcodebuild` and zip builds; [`apps/connector/README.md`](../apps/connector/README.md) has the steps.

## npm packages

There is no publish flow. Changesets and the `release.yml` workflow were removed on purpose in `379a8f38` (2026-08-25) and nothing replaced them, so version bumps here do not reach the registry. `@status-im/js` is at 1.2.2 in the repo while npm has 1.2.1 (published 2025-12-10), `@status-im/components` is at 1.2.0 against 1.1.0 on npm, and `@status-im/ethereum-provider` is not private yet has never been published. The `CHANGELOG.md` files stay as history.

Publishing by hand is possible but has no owner. Until there is a flow, treat the npm badges in the root [README.md](../README.md) as the state of the registry, not of the code.
