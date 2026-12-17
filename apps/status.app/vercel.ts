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
      'dependabot/npm_and_yarn/playwright-*': false,
      'docs/**': false,
      '**/*-no-deploy': false,
    },
  },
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
