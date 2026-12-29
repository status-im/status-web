import { expect } from '@playwright/test'

import { getExtensionPage } from './extension-page.js'
import { NotificationPage } from './notification.page.js'
import { OnboardingPage } from './onboarding.page.js'

import type { BrowserContext, Page } from '@playwright/test'

const SAVED_STATE_TIMEOUT_MS = 60_000

export class MetaMaskPage {
  readonly onboarding: OnboardingPage
  readonly notification: NotificationPage

  constructor(
    private readonly context: BrowserContext,
    private readonly extensionId: string,
  ) {
    this.onboarding = new OnboardingPage(context, extensionId)
    this.notification = new NotificationPage(context, extensionId)
  }

  /** Find the MetaMask extension page in the current context */
  async getExtensionPage(): Promise<Page> {
    return getExtensionPage(this.context, this.extensionId)
  }

  async unlock(password: string): Promise<void> {
    const page = await this.getExtensionPage()
    await page.getByTestId('unlock-password').fill(password)
    await page.getByTestId('unlock-submit').click()
    await page.getByTestId('account-menu-icon').waitFor()
  }

  async waitForSavedConnection(dAppOrigin: string): Promise<void> {
    const page = await this.context.newPage()
    await page.goto(`chrome-extension://${this.extensionId}/manifest.json`)

    await expect
      .poll(
        () =>
          page.evaluate(async origin => {
            const { chrome } = globalThis as any
            const saved = await chrome.storage.local.get([
              'OnboardingController',
              'PermissionController',
            ])
            return {
              onboarded: saved.OnboardingController?.completedOnboarding,
              connected: !!saved.PermissionController?.subjects?.[origin],
            }
          }, dAppOrigin),
        { timeout: SAVED_STATE_TIMEOUT_MS },
      )
      .toEqual({ onboarded: true, connected: true })
    await page.close()
  }

  /**
   * Connect MetaMask to a dApp page.
   * 1. Clicks "Connect wallet" on the hub page
   * 2. Selects MetaMask from ConnectKit dialog
   * 3. Approves the connection in the MetaMask notification popup
   */
  async connectToDApp(hubPage: Page): Promise<void> {
    const connectButton = hubPage
      .getByRole('button', { name: /connect/i })
      .first()
    await connectButton.click()

    await hubPage.getByRole('button', { name: 'MetaMask' }).click()

    await this.notification.approveConnection()
  }

  /** Approve a transaction in the MetaMask notification popup */
  async approveTransaction(contentTimeout?: number): Promise<void> {
    await this.notification.approveTransaction(contentTimeout)
  }

  /** Reject a transaction in the MetaMask notification popup */
  async rejectTransaction(): Promise<void> {
    await this.notification.rejectTransaction()
  }

  /** Approve adding/switching to a new network */
  async switchNetwork(): Promise<void> {
    await this.notification.approveNetworkSwitch()
  }

  async approveNetworkSwitchIfPrompted(): Promise<void> {
    await this.notification.approveNetworkSwitchIfPrompted()
  }

  /** Dismiss pending "Add network" requests from the hub */
  async dismissPendingAddNetwork(): Promise<void> {
    await this.notification.dismissPendingAddNetwork()
  }

  /** Approve a token spending allowance */
  async approveTokenSpend(): Promise<void> {
    await this.notification.approveTokenSpend()
  }

  /** Sign a message (SIWE or EIP-712) */
  async signMessage(): Promise<void> {
    await this.notification.signMessage()
  }
}
