# CI

How the [`CI` workflow](../.github/workflows/ci.yml) checks a pull request, and what [`turbo.json`](../turbo.json) has to declare so that a cached result can be trusted.

## Jobs

| Job                        | What it runs                                                 |
| -------------------------- | ------------------------------------------------------------ |
| `Build status.app`         | `build` for status.app and the packages it uses              |
| `Build other-apps`         | `build` for every other app and package                      |
| `Lint, typecheck and test` | `lint`, `typecheck`, `test` (not for `e2e`), then formatting |
| `Build and Test`           | nothing, it fails unless the other jobs succeeded            |

`master` requires the check named `Build and Test`, so keep that name. status.app has its own job because its build takes about as long as all the others together.

A new push to a pull request cancels the run in progress. Pushes to `develop` and `master` are never cancelled, and two pushes of the same commit run one after the other, so a release to `master` reuses what `develop` just built.

The jobs share the [`setup`](../.github/actions/setup/action.yml) action. The pnpm store is not cached: restoring it takes as long as downloading the packages. Submodules are cloned in the background during the install, at depth 1, so `git log` in a build sees only the last commit.

The E2E workflows ([`e2e.yml`](../.github/workflows/e2e.yml), [`e2e-wallet.yml`](../.github/workflows/e2e-wallet.yml) and [`e2e-daily.yml`](../.github/workflows/e2e-daily.yml)) install the Node version in the root [`.node-version`](../.node-version), currently 26.15.1. A pull request that changes that file runs all three, so a Node upgrade is tested before it merges.

## Formatting

On a pull request, the `Lint, typecheck and test` job runs `prettier --check` on the files that differ from the base branch. Files the pull request does not touch are not checked, so old unformatted files only fail once someone changes or renames them. The step also runs when lint or a test fails. It comes after them because the Tailwind plugin of Prettier loads the built `dist` of the packages.

The [pre-commit hook](../.husky/pre-commit) first runs the `lint-staged` rules of each workspace, which can block the commit, then formats every staged file CI would check. If Prettier fails in that second pass, for example because the packages are not built, the hook prints the error and lets the commit through. It skips that pass when a file is partly staged, because `lint-staged` can put the unstaged lines back in the wrong place.

To fix a failure, run `pnpm format:changed`. It formats new files and those that differ from your local `origin/develop`, so fetch first. If Prettier cannot find a module, run `pnpm build` once.

The Markdown and MDX files in `apps/status.app/content` are ignored, because Prettier breaks lists inside MDX components. The `lint-staged` rules of status.app run remark on them instead.

## Turbo cache

Each job keeps Turbo's local cache (`.turbo/cache`) in `actions/cache`, under the key `turbo-<job>-<os>-<commit>`, and restores the latest one with the same prefix. A pull request reads its own caches first, then those of `develop`. Its own caches are not visible to other branches.

The [`save-turbo-cache`](../.github/actions/save-turbo-cache/action.yml) action drops the entries the run did not use and saves nothing when every task was cached. Entries older than 7 days are deleted after the restore, so each task really runs at least once a week.

To see why a task ran or not, compare its inputs with `pnpm exec turbo run <task> --filter=<name> --dry=json`. To run everything from scratch locally, add `--force`.

## What a hash covers

Turbo skips a task when its hash is known. The hash covers the files git tracks in the package, the versions of its dependencies in the lockfile, the hashes of the tasks it depends on, and the env vars listed in `env`. A task that reads anything else can pass on a stale result, so `turbo.json` declares the rest:

- `lint`, `typecheck` and `test` depend on `^build`, because they read the `dist` of the workspace packages.
- The `typecheck` script of a package writes into its `dist`, so it depends on the package's own `build`. Without that, both run at once and the `.d.ts` files can go missing from the cached `dist`. Add the same entry for a new package that has both scripts.
- `get.status.app` compiles source and assets of status.app through aliases. Its `build` and `lint` depend on `status.app#sources`, a task without a script whose hash covers every file and dependency of status.app.
- `hub` renders legal documents from `apps/status.network/content`. They are inputs of `hub#generate:legal-dates`, which its `build` and `lint` depend on.
- Submodules inside a package are covered by their commit.
- `globalDependencies` lists the root files that several tasks read. The `setup` action is one of them because it pins the Foundry version.
- Use `env`, not `passThroughEnv`, for a variable that ends up in a build. Turbo does not hash the variables in `passThroughEnv`.
- Turbo adds every `NEXT_PUBLIC_*` variable to the hash of a package that depends on `next`. `@status-im/wallet` and `@status-im/status-network` do not read any, so their `build` opts out.

A build that fetches remote content, such as blog posts, does not see changes in it until the entry expires. CI throws the output away, so only a break caused by new content shows up late.
