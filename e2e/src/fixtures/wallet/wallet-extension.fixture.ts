import {
  deriveWalletAddress,
  loadEnvConfig,
  requireWalletSeedPhrase,
} from '@config/env.js'
import {
  WALLET_EXTENSION_PATH,
  WALLET_FUND_ETH,
  WALLET_PAGE,
  WALLET_TEST_PASSWORD,
  WALLET_VIEWPORT,
} from '@constants/wallet.js'
import { AnvilRpcHelper } from '@helpers/anvil-rpc.js'
import { captureNativeTokenBody } from '@helpers/native-token-fixture.js'
import { WalletOnboardingPage } from '@pages/wallet/onboarding.page.js'
import { WalletPortfolioPage } from '@pages/wallet/portfolio.page.js'
import { WalletSendModalPage } from '@pages/wallet/send-modal.page.js'
import { WalletSwapDrawerPage } from '@pages/wallet/swap-drawer.page.js'
import { chromium, expect, test as base } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createLifiMock, type LifiMock } from './lifi-mock.js'
import {
  installWalletDataSeam,
  type WalletDataSeamController,
} from './status-api-mocks.js'

import type { BrowserContext, Page } from '@playwright/test'

/**
 * Wallet-extension E2E fixture.
 *
 * Loads the Status wallet dev build, redirects all chain I/O to the local Anvil
 * mainnet fork (via apps/api -> rpc-router, wired by the webServer/env), and
 * renders a funded portfolio through the data seam.
 *
 * Onboarding: the seed is imported through the UI once per worker. Every test
 * starts Chrome on its own copy of that profile. The session key lives in
 * chrome.storage.session, so each test starts with a locked wallet and the
 * password prompt always shows.
 *
 * Isolation: each test runs between a snapshot and a revert of the mainnet fork.
 * evm_revert keeps pending transactions and the next base fee, so the fixture
 * mines before it reverts and sets the base fee before each test. Requires
 * workers: 1 (one shared fork).
 *
 * Native ETH source only (Anvil can't serve Alchemy enhanced APIs); the seam
 * supplies the portfolio list + a balance-patched nativeToken so the send/swap
 * UIs see the funded balance deterministically.
 */

const FUND_WEI = BigInt(WALLET_FUND_ETH) * 10n ** 18n
const CALM_BASE_FEE_WEI = 10n ** 9n

// Seam controller per context, so the `dataSeam` fixture can expose the same
// controller installed once by `walletContext` (avoids double-registering routes).
const seamControllers = new WeakMap<BrowserContext, WalletDataSeamController>()
const lifiMocks = new WeakMap<BrowserContext, LifiMock>()

export interface WalletWorkerFixtures {
  fundedFork: AnvilRpcHelper
  onboardedProfile: string
}

export interface WalletFixtures {
  anvilRpc: AnvilRpcHelper
  walletContext: BrowserContext
  dataSeam: WalletDataSeamController
  /** li.quest mock installed on the context — mutate to shape swap quotes. */
  lifiMock: LifiMock
  /** Onboarded extension page sitting on /portfolio/assets. */
  walletPage: Page
  portfolio: WalletPortfolioPage
  sendModal: WalletSendModalPage
  swapDrawer: WalletSwapDrawerPage
}

async function launchWallet(
  profileDir: string,
  walletAddress: string,
): Promise<BrowserContext> {
  const nativeTokenBody = await captureNativeTokenBody(
    walletAddress,
    WALLET_FUND_ETH,
  )
  const headless = process.env.E2E_HEADLESS === '1'
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    headless,
    args: [
      `--disable-extensions-except=${WALLET_EXTENSION_PATH}`,
      `--load-extension=${WALLET_EXTENSION_PATH}`,
      '--no-first-run',
      '--disable-default-apps',
      ...(headless
        ? [`--screen-info={${WALLET_VIEWPORT.width}x${WALLET_VIEWPORT.height}}`]
        : []),
    ],
    viewport: WALLET_VIEWPORT,
  })

  // Install the data seam once, before any page loads, so the extension's
  // first portfolio/token reads are served from it.
  const lifi = createLifiMock()
  const controller = await installWalletDataSeam(context, {
    ethBalance: WALLET_FUND_ETH,
    nativeTokenBody,
    lifi,
    logUnmocked: false,
  })
  seamControllers.set(context, controller)
  lifiMocks.set(context, lifi)

  return context
}

async function openWalletPage(context: BrowserContext): Promise<Page> {
  const findExtensionTab = () =>
    context.pages().find(page => page.url().startsWith('chrome-extension://'))

  await expect
    .poll(() => !!findExtensionTab(), {
      message: 'the extension did not open its tab',
      timeout: 30_000,
      intervals: [50],
    })
    .toBe(true)

  const page = findExtensionTab()!
  await page.goto(new URL(WALLET_PAGE, page.url()).href)
  return page
}

export const test = base.extend<WalletFixtures, WalletWorkerFixtures>({
  fundedFork: [
    async ({}, use, workerInfo) => {
      if (workerInfo.config.workers > 1) {
        throw new Error(
          'wallet-extension.fixture requires workers: 1 (one shared fork).',
        )
      }

      const env = loadEnvConfig()
      const helper = new AnvilRpcHelper(
        env.ANVIL_MAINNET_RPC,
        env.ANVIL_LINEA_RPC,
        deriveWalletAddress(requireWalletSeedPhrase()),
      )

      // Light reachability check only — requireHealthy() reads contract code
      // (SNT/WETH/LINEA) which triggers archive requests the non-archive fork
      // upstream rejects. The wallet send/swap flows don't need those contracts.
      if (!(await helper.healthCheck(helper.mainnetRpc))) {
        throw new Error(
          `Anvil mainnet fork not reachable at ${env.ANVIL_MAINNET_RPC}. Run: pnpm anvil:up`,
        )
      }
      await helper.setEthBalance(FUND_WEI)

      await use(helper)
    },
    { scope: 'worker' },
  ],

  onboardedProfile: [
    async ({ fundedFork }, use) => {
      const profileDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'pw-wallet-onboarded-'),
      )
      const context = await launchWallet(profileDir, fundedFork.walletAddress)
      const page = await openWalletPage(context)

      const onboarding = new WalletOnboardingPage(page)
      await onboarding.waitForReady()
      await onboarding.importWallet(
        requireWalletSeedPhrase(),
        WALLET_TEST_PASSWORD,
      )
      await expect(
        page.getByText(fundedFork.walletAddress, { exact: true }),
        'the imported account is not the one funded on the fork',
      ).toBeVisible()
      await context.close()

      await use(profileDir)

      fs.rmSync(profileDir, { recursive: true, force: true })
    },
    { scope: 'worker' },
  ],

  // --- Anvil mainnet fork: snapshot/revert isolation --------------------------
  anvilRpc: async ({ fundedFork }, use) => {
    const snapshot = await fundedFork.snapshot()
    // Auto-mine by default; congestion profiles override per-test.
    await fundedFork.enableAutoMining()
    await fundedFork.setNextBlockBaseFee(CALM_BASE_FEE_WEI)
    await fundedFork.mineBlock()

    await use(fundedFork)

    await fundedFork.mineBlock()
    await fundedFork.revert(snapshot)
  },

  // --- Wallet context: launch on a copy of the onboarded profile, seam --------
  walletContext: async ({ anvilRpc, onboardedProfile }, use) => {
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-wallet-'))
    fs.cpSync(onboardedProfile, profileDir, { recursive: true })
    const context = await launchWallet(profileDir, anvilRpc.walletAddress)

    await use(context)

    await context.close().catch(() => {})
    fs.rmSync(profileDir, { recursive: true, force: true })
  },

  // Expose the controller installed by walletContext so tests can mutate
  // activity/balance state mid-flow.
  dataSeam: async ({ walletContext }, use) => {
    const controller = seamControllers.get(walletContext)
    if (!controller) throw new Error('data seam was not installed on context')
    await use(controller)
  },

  lifiMock: async ({ walletContext }, use) => {
    const lifi = lifiMocks.get(walletContext)
    if (!lifi) throw new Error('lifi mock was not installed on context')
    await use(lifi)
  },

  // --- Onboarded page on the portfolio ---------------------------------------
  walletPage: async ({ walletContext }, use) => {
    const page = await openWalletPage(walletContext)
    await new WalletPortfolioPage(page).waitForReady()

    await use(page)
  },

  portfolio: async ({ walletPage }, use) => {
    await use(new WalletPortfolioPage(walletPage))
  },

  sendModal: async ({ walletPage }, use) => {
    await use(new WalletSendModalPage(walletPage))
  },

  swapDrawer: async ({ walletPage }, use) => {
    await use(new WalletSwapDrawerPage(walletPage))
  },
})

export { expect }
