import path from 'node:path'
import { fileURLToPath } from 'node:url'

import './src/config/env.server.mjs'
import './src/config/env.client.mjs'

// eslint-disable-next-line import/no-unresolved
import createNextIntlPlugin from 'next-intl/plugin'
// eslint-disable-next-line import/no-unresolved
import withVercelToolbar from '@vercel/toolbar/plugins/next'

import { getFeedSnapshots } from './scripts/feed-snapshots.mjs'
import { serverEnv } from './src/config/env.server.mjs'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Keep live handlers available in local development for capturing fresh snapshots.
const feedSnapshots =
  serverEnv.NODE_ENV === 'development' ? [] : getFeedSnapshots()
// Node-only modules that must resolve to an empty module in browser bundles.
// note: Google Spreadsheet API pulls in fs/tls/net/child_process.
const browserEmptyModule = { browser: './src/empty-module.ts' }

/** @type {import('next').NextConfig} */
let config = {
  agentRules: false,
  env: {
    BLOG_MAINTENANCE_MODE:
      process.env.BLOG_MAINTENANCE_MODE === '1' ? '1' : '0',
  },
  // Self-hosting: emit a standalone server bundle (Dockerfile copies .next/standalone/).
  // why: https://nextjs.org/docs/app/api-reference/config/next-config-js/output#automatically-copying-traced-files
  ...(serverEnv.NODE_ENV === 'production' && { output: 'standalone' }),
  // Trace the whole pnpm workspace so transitive workspace deps end up in standalone.
  outputFileTracingRoot: path.join(__dirname, '../../'),
  // Contentlayer generates files outside the default trace scope; pull them in explicitly.
  outputFileTracingIncludes: {
    '/**/*': ['./.contentlayer/generated/**/*'],
    // Read at runtime by blog/_utils/search.server.ts, which opts out of tracing.
    '/api/blog/search': ['./public/blog-search-index.json'],
    '/**/blog': ['./public/blog-search-index.json'],
  },
  reactStrictMode: true,
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'],
  // Keep SEO metadata in <head>; Search Console ignores streamed canonicals.
  // why: https://nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots
  htmlLimitedBots: /.*/,

  // runs on the root level
  typescript: {
    ignoreBuildErrors: false,
  },

  images: {
    qualities: [60, 75, 100],
    // disableStaticImages: true,

    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '**',
      },
      {
        protocol: 'https',
        hostname: 'coin-images.coingecko.com',
        port: '',
        pathname: '/markets/images/**',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
        port: '',
        pathname: '/u/**',
      },
    ],
  },
  experimental: {
    // Bound Ghost load while prerendering archives.
    cpus: 2,
    staticGenerationMaxConcurrency: 1,
  },
  turbopack: {
    resolveAlias: {
      '@achingbrain/nat-port-mapper': browserEmptyModule,
      fs: browserEmptyModule,
      tls: browserEmptyModule,
      net: browserEmptyModule,
      child_process: browserEmptyModule,
    },
  },
  // Only used by `build:webpack` (fallback for one release). Mirrors turbopack.resolveAlias.
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        '@achingbrain/nat-port-mapper': false,
      }
      config.resolve.fallback.fs = false
      config.resolve.fallback.tls = false
      config.resolve.fallback.net = false
      config.resolve.fallback.child_process = false
    }

    return config
  },
  transpilePackages: [
    '@status-im/icons',
    '@status-im/components',
    '@status-im/colors',
    '@status-im/js',
    // '@achingbrain/nat-port-mapper',
    // 'js-waku',
    // 'libp2p',
    // why: https://github.com/hashicorp/next-mdx-remote/issues/467#issuecomment-2432166413
    // 'next-mdx-remote',
    // 'next-contentlayer',
    // 'contentlayer',
    // '@contentlayer/source-files',
    // '@contentlayer/source-remote-files',
    // '@contentlayer/utils',
  ],
  async rewrites() {
    return {
      beforeFiles: feedSnapshots.map(({ source, file }) => ({
        source,
        destination: `/feeds/${file}`,
      })),
    }
  },
  headers: async () => {
    return [
      ...feedSnapshots.map(({ source, atom }) => ({
        source,
        headers: [
          {
            key: 'Content-Type',
            value: atom
              ? 'application/xml; charset=utf-8'
              : 'application/rss+xml; charset=utf-8',
          },
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=300' },
        ],
      })),
      {
        source: '/.well-known/apple-app-site-association',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
    ]
  },
  async redirects() {
    return [
      {
        source: '/status-network',
        destination: 'https://status.network',
        permanent: false,
      },
      {
        source: '/feature-upvote',
        destination: 'https://discuss.status.app/c/features/51',
        permanent: false,
      },
      {
        source: '/wallet',
        destination: '/help/wallet',
        statusCode: 301,
      },
      {
        source: '/wallet/delete-your-status-wallet-or-wallet-account',
        destination: '/help/wallet/delete-your-status-wallet-accounts',
        statusCode: 301,
      },
      {
        source: '/wallet/:slug+',
        destination: '/help/wallet/:slug+',
        statusCode: 301,
      },
      {
        source: '/messaging',
        destination: '/help/messaging',
        statusCode: 301,
      },
      {
        source: '/messaging/:slug+',
        destination: '/help/messaging/:slug+',
        statusCode: 301,
      },
      {
        source: '/profile',
        destination: '/help/profile',
        statusCode: 301,
      },
      {
        source: '/profile/:slug+',
        destination: '/help/profile/:slug+',
        statusCode: 301,
      },
      {
        source: '/keycard/if-you-can-t-unlock-your-keycard',
        destination: '/help/keycard/if-you-can-t-unblock-your-keycard',
        statusCode: 301,
      },
      {
        source: '/keycard/:slug+',
        destination: '/help/keycard/:slug+',
        statusCode: 301,
      },
      {
        source: '/communities',
        destination: '/help/communities',
        statusCode: 301,
      },
      {
        source: '/communities/set-up-channel-permissions',
        destination: '/help/communities/set-up-your-channel-permissions',
        statusCode: 301,
      },
      {
        source: '/communities/:slug+',
        destination: '/help/communities/:slug+',
        statusCode: 301,
      },
      {
        source: '/getting-started',
        destination: '/help/getting-started',
        statusCode: 301,
      },
      {
        source: '/getting-started/:slug+',
        destination: '/help/getting-started/:slug+',
        statusCode: 301,
      },
      // Legacy /features/* pages.
      {
        source: '/features/wallet',
        destination: '/help/wallet',
        statusCode: 301,
      },
      {
        source: '/features/communities',
        destination: '/help/communities',
        statusCode: 301,
      },
      {
        source: '/features/create-community',
        destination: '/help/communities/create-a-status-community',
        statusCode: 301,
      },
      // Renamed help-doc slugs.
      {
        source: '/help/wallet/delete-your-status-wallet-or-wallet-account',
        destination: '/help/wallet/delete-your-status-wallet-accounts',
        statusCode: 301,
      },
      {
        source: '/help/communities/set-up-channel-permissions',
        destination: '/help/communities/set-up-your-channel-permissions',
        statusCode: 301,
      },
      {
        source: '/help/keycard/if-you-can-t-unlock-your-keycard',
        destination: '/help/keycard/if-you-can-t-unblock-your-keycard',
        statusCode: 301,
      },
      {
        source: '/help/wallet/install-the-status-connector-extension',
        destination: '/help/wallet/connect-to-dapps-using-walletconnect',
        statusCode: 301,
      },
      {
        source: '/help/wallet/connect-to-dapps-using-status-connector',
        destination: '/help/wallet/connect-to-dapps-using-walletconnect',
        statusCode: 301,
      },
      // Page 1 of an archive is the archive root, so `/page/1` would be a
      // second URL for the same listing. The locale-prefixed forms are listed
      // too: `localePrefix: 'as-needed'` strips `/en` today, but only while
      // `en` is the sole locale. `resolvePageParam` backstops both.
      {
        source: '/blog/page/1',
        destination: '/blog',
        statusCode: 301,
      },
      {
        source: '/blog/tag/:slug/page/1',
        destination: '/blog/tag/:slug',
        statusCode: 301,
      },
      {
        source: '/blog/author/:slug/page/1',
        destination: '/blog/author/:slug',
        statusCode: 301,
      },
      {
        source: '/:locale(en)/blog/page/1',
        destination: '/:locale/blog',
        statusCode: 301,
      },
      {
        source: '/:locale(en)/blog/tag/:slug/page/1',
        destination: '/:locale/blog/tag/:slug',
        statusCode: 301,
      },
      {
        source: '/:locale(en)/blog/author/:slug/page/1',
        destination: '/:locale/blog/author/:slug',
        statusCode: 301,
      },
      // Legacy status.im paths still crawled and returning 404. Only the ones
      // whose modern equivalent is unambiguous; the rest stay 404 on purpose.
      {
        source: '/index',
        destination: '/',
        statusCode: 301,
      },
      {
        source: '/token',
        destination: '/snt',
        statusCode: 301,
      },
      {
        source: '/guide',
        destination: '/help',
        statusCode: 301,
      },
      {
        source: '/features/messenger',
        destination: '/help/messaging',
        statusCode: 301,
      },
      // Renamed spec slug.
      {
        source: '/specs/status-payload',
        destination: '/specs/status-payloads',
        statusCode: 301,
      },
      {
        source: '/specs/account-address',
        destination: '/specs/status-account-address',
        statusCode: 301,
      },
      {
        source: '/specs/status-community-history-archives',
        destination: '/specs/status-community-history-service',
        statusCode: 301,
      },
    ]
  },
}

// Contentlayer content is generated by `build:content` / `dev:content`, not by a bundler plugin.
const plugins = [withNextIntl, withVercelToolbar()]

export default () => {
  for (const plugin of plugins) {
    config = {
      ...config,
      ...plugin(config),
    }
  }

  return config
}
