import {
  deriveWalletAddress,
  loadEnvConfig,
  requireWalletPassword,
  requireWalletSeedPhrase,
} from '@config/env.js'
import { GUSD_STABLECOIN_VAULTS } from '@constants/hub/vaults.js'
import { AnvilRpcHelper } from '@helpers/anvil-rpc.js'
import {
  buildServiceWorkerPatch,
  PATCH_MARKER,
} from '@helpers/service-worker-patch.js'
import {
  disableSmartTransactionsInFiles,
  restoreSmartTransactionsFiles,
} from '@helpers/stx-patcher.js'
import { MetaMaskPage } from '@pages/metamask/metamask.page.js'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { openHubPage, routeHubRpcToAnvil } from './hub/anvil-hub.js'
import { test as walletTest } from './hub/wallet-connected.fixture.js'
import { launchMetaMaskContext } from './metamask.fixture.js'

/**
 * Anvil fixture — wallet/on-chain tests against local Anvil forks.
 *
 * Provides a MetaMask wallet connected to the Hub, with both the extension's
 * internal RPC and the Hub frontend RPC redirected to local Anvil forks, plus
 * an AnvilRpcHelper for funding and snapshot/revert isolation. Feature-specific
 * setup (e.g. funding vault tokens) belongs in the consuming test, not here.
 *
 * Lifecycle, per worker: fund ETH on both forks → onboard MetaMask and connect
 * it to the Hub once, in a separate process that writes a browser profile →
 * snapshot. Per test: revert → re-snapshot → launch on a copy of that profile,
 * in that order: MetaMask caches the block number it sees at startup, and its
 * calls fail if the fork then goes back to an earlier block.
 *
 * The snapshot comes after the connect flow on purpose: evm_revert drops the
 * fork state fetched since the snapshot, so a snapshot of a cold fork makes
 * every test fetch the Hub's reads again. The separate process keeps the seed
 * phrase out of the report steps and traces.
 *
 * RPC interception (two layers):
 *   Layer 1: SW fetch patch (file-level, before LavaMoat) — MetaMask internal RPC
 *   Layer 2: context.route() — Hub frontend RPC (wagmi http transports)
 *
 * Playwright's context.route() does NOT intercept service worker fetch().
 * Worker.evaluate() is blocked by LavaMoat. Hence the file-level patch.
 */

/** ETH balance funded to the wallet on each Anvil fork before tests (10 ETH) */
const ANVIL_FUND_ETH_WEI = 10n * 10n ** 18n
const PROFILE_TIMEOUT_MS = 150_000
const WORKER_SETUP_TIMEOUT_MS = 180_000

interface AnvilFixtures {
  anvilRpc: AnvilRpcHelper
}

interface AnvilWorkerFixtures {
  connectedWallet: {
    helper: AnvilRpcHelper
    profileDir: string
    snapshots: { mainnet: string; linea: string }
  }
}

function patchExtension(
  extensionPath: string,
  mainnetRpc: string,
  lineaRpc: string,
): () => void {
  const swFilePath = path.join(extensionPath, 'scripts', 'app-init.js')
  const currentContent = fs.readFileSync(swFilePath, 'utf-8')
  const patchEnd = currentContent.includes(PATCH_MARKER)
    ? currentContent.indexOf('})();\n')
    : -1
  const originalContent =
    patchEnd === -1
      ? currentContent
      : currentContent.slice(patchEnd + '})();\n'.length)

  fs.writeFileSync(
    swFilePath,
    buildServiceWorkerPatch(mainnetRpc, lineaRpc) + originalContent,
  )
  disableSmartTransactionsInFiles(extensionPath)

  return () => {
    fs.writeFileSync(swFilePath, originalContent)
    restoreSmartTransactionsFiles()
  }
}

async function buildConnectedProfile(profileDir: string): Promise<void> {
  const script = path.join(
    import.meta.dirname,
    'hub',
    'build-connected-profile.ts',
  )
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', script, profileDir],
    {
      cwd: path.resolve(import.meta.dirname, '../..'),
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: PROFILE_TIMEOUT_MS,
    },
  )
  let errors = ''
  child.stdout.on('data', chunk => process.stdout.write(chunk))
  child.stderr.on('data', chunk => {
    errors += chunk
    process.stderr.write(chunk)
  })

  const [code] = await once(child, 'close')
  if (code !== 0) {
    throw new Error(`Could not connect MetaMask to the Hub:\n${errors}`)
  }
}

export const test = walletTest.extend<AnvilFixtures, AnvilWorkerFixtures>({
  connectedWallet: [
    async ({}, use, workerInfo) => {
      if (workerInfo.config.workers > 1) {
        throw new Error(
          'anvil.fixture requires workers: 1 (every worker would revert the same forks)',
        )
      }

      const env = loadEnvConfig()
      const helper = new AnvilRpcHelper(
        env.ANVIL_MAINNET_RPC,
        env.ANVIL_LINEA_RPC,
        deriveWalletAddress(requireWalletSeedPhrase()),
      )
      await helper.requireHealthy()
      await fundEth(helper)

      const restoreExtension = patchExtension(
        env.METAMASK_EXTENSION_PATH,
        env.ANVIL_MAINNET_RPC,
        env.ANVIL_LINEA_RPC,
      )
      const profileDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'pw-metamask-connected-'),
      )

      try {
        await Promise.all([
          helper.cacheTotalAssets(GUSD_STABLECOIN_VAULTS),
          buildConnectedProfile(profileDir),
        ])
        const snapshots = await helper.snapshotBoth()
        await use({ helper, profileDir, snapshots })
      } finally {
        fs.rmSync(profileDir, { recursive: true, force: true })
        restoreExtension()
      }
    },
    { scope: 'worker', timeout: WORKER_SETUP_TIMEOUT_MS },
  ],

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  extensionContext: async ({ connectedWallet, anvilRpc: _anvilRpc }, use) => {
    await launchMetaMaskContext(use, {
      templateDir: connectedWallet.profileDir,
      extraChromeArgs: [
        '--disable-gpu',
        '--disable-software-rasterizer',
        '--disable-dev-shm-usage',
      ],
    })
  },

  metamask: async ({ extensionContext, extensionId }, use) => {
    const metamask = new MetaMaskPage(extensionContext, extensionId)
    await metamask.unlock(requireWalletPassword())
    await use(metamask)
  },

  anvilRpc: async ({ connectedWallet }, use) => {
    const { helper, snapshots } = connectedWallet

    try {
      await helper.revertBoth(snapshots)
    } catch (err) {
      console.log(
        `[anvil-fixture] revertBoth failed: ${err instanceof Error ? err.message : err}. ` +
          `Re-establishing base state from current Anvil state.`,
      )
      // Re-fund ETH on both forks. Feature-specific token balances are the
      // consuming test's responsibility, so nothing to reset here.
      await fundEth(helper)
    }
    connectedWallet.snapshots = await helper.snapshotBoth()

    // Force auto-mining — interval mining can leave the second tx in
    // multi-step flows (e.g. approve → action) pending with null receipt
    await helper.enableAutoMining()
    await helper.enableAutoMining(helper.lineaRpc)

    await use(helper)
  },

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  hubPage: async ({ extensionContext, metamask: _metamask }, use) => {
    const env = loadEnvConfig()
    await routeHubRpcToAnvil(
      extensionContext,
      env.ANVIL_MAINNET_RPC,
      env.ANVIL_LINEA_RPC,
    )

    await use(await openHubPage(extensionContext, env.BASE_URL))

    await extensionContext.unrouteAll({ behavior: 'ignoreErrors' })
  },
})

async function fundEth(helper: AnvilRpcHelper): Promise<void> {
  await Promise.all([
    helper.setEthBalance(ANVIL_FUND_ETH_WEI),
    helper.setEthBalance(ANVIL_FUND_ETH_WEI, helper.lineaRpc),
  ])
}
