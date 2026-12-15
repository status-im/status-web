import {
  blogMaintenanceHeaders,
  isBlogInMaintenance,
} from './src/config/blog-maintenance'

export const config = {
  fluid: true,
  functions: {
    'src/app/**/*': {
      maxDuration: 15,
    },
  },
  git: {
    deploymentEnabled: {
      develop: false,
      master: false,
      'dependabot/npm_and_yarn/playwright-*': false,
      'docs/**': false,
      '**/*-no-deploy': false,
    },
  },
  ignoreCommand:
    'case "$VERCEL_GIT_COMMIT_REF" in develop|master) exit 1 ;; esac; git diff --quiet $(git rev-parse -q --verify HEAD^2 || echo HEAD^) HEAD ../../{patches,package.json,turbo.json} ../../packages/{colors,icons,components,status-js} ./',
  installCommand:
    'pnpm install --dir ../../ --frozen-lockfile --filter status.app...',
  buildCommand: 'turbo run build --cwd ../../ --filter=./apps/status.app...',
  ...(isBlogInMaintenance() && {
    routes: [
      {
        src: '^/_next/static/blog-maintenance\\.html$',
        dest: '/blog-maintenance.html',
        check: true,
      },
      {
        src: '^/(?:en/)?blog/(?!icon(?:-[a-z0-9]+)?\\.png/?$).+$',
        dest: '/blog-maintenance.html',
        check: true,
        status: 503,
        headers: blogMaintenanceHeaders,
      },
    ],
  }),
}
