import { NOTIFICATION_TIMEOUTS } from '@constants/timeouts.js'
import { expect, type Page } from '@playwright/test'

import type { MetaMaskPage } from '@pages/metamask/metamask.page.js'

/** Hex chain id for `wallet_switchEthereumChain` / `eth_chainId` polling. */
export function chainIdHex(chainId: number): string {
  return `0x${chainId.toString(16)}`
}

/**
 * Force-switch MetaMask to a specific chain via the hub page.
 *
 * 1. Dismiss any pending "Add Network" request from the hub
 * 2. Request `wallet_switchEthereumChain` through the hub page's injected provider
 * 3. Approve the network switch in MetaMask
 */
export async function switchMetaMaskToChain(
  hubPage: Page,
  metamask: MetaMaskPage,
  chainIdHex: string,
): Promise<void> {
  await metamask.dismissPendingAddNetwork()

  await hubPage.evaluate(chainId => {
    ;(window as any).ethereum
      ?.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId }],
      })
      .catch(() => {})
  }, chainIdHex)

  await metamask.switchNetwork()
}

/**
 * Read the account currently connected to the dApp via the injected provider.
 *
 * Use this when seeding on-chain state the Hub reads back: the Hub reads
 * `balanceOf(connectedAccount)`, so funding must target the connected MetaMask
 * account (the seed's account 0).
 */
export async function getConnectedAddress(page: Page): Promise<string> {
  const address = await page.evaluate(async () => {
    const eth = (
      window as { ethereum?: { request: (a: unknown) => Promise<string[]> } }
    ).ethereum
    if (!eth) return undefined
    const accounts = await eth.request({ method: 'eth_accounts' })
    return accounts?.[0]
  })

  if (!address) {
    throw new Error(
      'No connected account found on the dApp page — is MetaMask connected?',
    )
  }
  return address
}

async function readWalletChain(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const eth = (
      window as {
        ethereum?: { request: (a: unknown) => Promise<string> }
      }
    ).ethereum
    if (!eth) return null
    return eth.request({ method: 'eth_chainId' })
  })
}

/**
 * Poll until the dApp provider reports the expected chain, approving the switch
 * if MetaMask prompts for it.
 * Use after a network switch before submitting a chain-specific transaction.
 */
export async function waitForWalletChain(
  page: Page,
  metamask: MetaMaskPage,
  chainId: number,
  timeoutMs = 20_000,
): Promise<void> {
  const expected = chainIdHex(chainId)
  await expect
    .poll(
      async () => {
        const chain = await readWalletChain(page)
        if (chain !== expected) await metamask.approveNetworkSwitchIfPrompted()
        return chain
      },
      { timeout: timeoutMs, intervals: [100] },
    )
    .toBe(expected)
}

/**
 * Dismiss the SIWE / ConnectKit dialog if it appeared after a network change.
 */
export async function dismissSiweDialogIfPresent(
  page: Page,
  timeout = NOTIFICATION_TIMEOUTS.OPTIONAL_ELEMENT,
): Promise<void> {
  const siweClose = page.locator(
    'button[aria-label="Close"], [data-testid="connectkit-close"]',
  )
  if (await siweClose.isVisible({ timeout }).catch(() => false)) {
    await siweClose.click()
  }
}
