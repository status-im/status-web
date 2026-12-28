import {
  deriveWalletAddress,
  loadEnvConfig,
  requireWalletPassword,
  requireWalletSeedPhrase,
} from '@config/env.js'
import { getConnectedAddress } from '@helpers/hub-test-helpers.js'
import { MetaMaskPage } from '@pages/metamask/metamask.page.js'

import {
  launchMetaMaskContext,
  resolveExtensionId,
} from '../metamask.fixture.js'
import { openHubPage, routeHubRpcToAnvil } from './anvil-hub.js'

import type { BrowserContext, Page } from '@playwright/test'

const MAX_CONNECT_ATTEMPTS = 2
const HUB_READS_TIMEOUT_MS = 90_000

const profileDir = process.argv[2]
const env = loadEnvConfig()
const seedPhrase = requireWalletSeedPhrase()
const password = requireWalletPassword()

try {
  await launchMetaMaskContext(
    async context => {
      const metamask = new MetaMaskPage(
        context,
        await resolveExtensionId(context),
      )
      const startedAt = Date.now()
      await metamask.onboarding.importWallet(seedPhrase, password)
      console.log(
        `[connected-profile] onboarded in ${Date.now() - startedAt}ms`,
      )

      await routeHubRpcToAnvil(
        context,
        env.ANVIL_MAINNET_RPC,
        env.ANVIL_LINEA_RPC,
      )

      const page = await connectHub(context, metamask)
      const connected = await getConnectedAddress(page)
      const funded = deriveWalletAddress(seedPhrase)
      if (connected.toLowerCase() !== funded.toLowerCase()) {
        throw new Error(
          `MetaMask connected ${connected}, but the harness funds ${funded}. ` +
            'Check WALLET_SEED_PHRASE for stray whitespace.',
        )
      }

      const saved = metamask.waitForSavedConnection(
        new URL(env.BASE_URL).origin,
      )
      await page.goto(new URL('/pre-deposits', env.BASE_URL).toString())
      await page
        .waitForLoadState('networkidle', { timeout: HUB_READS_TIMEOUT_MS })
        .catch(() =>
          console.warn('[connected-profile] Hub reads still running'),
        )
      await saved
      console.log(`[connected-profile] done in ${Date.now() - startedAt}ms`)
    },
    { profileDir },
  )
} catch (error) {
  console.error(error)
  process.exit(1)
}

async function connectHub(
  context: BrowserContext,
  metamask: MetaMaskPage,
): Promise<Page> {
  for (let attempt = 1; ; attempt++) {
    const page = await openHubPage(context, env.BASE_URL)
    try {
      await metamask.connectToDApp(page)
      return page
    } catch (error) {
      if (attempt === MAX_CONNECT_ATTEMPTS) throw error
      console.warn(`[connected-profile] connect failed: ${error}`)
      await page.close()
    }
  }
}
