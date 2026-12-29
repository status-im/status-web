import type { BrowserContext, Page } from '@playwright/test'

const AUTO_OPENED_TAB_TIMEOUT_MS = 3_000
const POLL_INTERVAL_MS = 50

export async function getExtensionPage(
  context: BrowserContext,
  extensionId: string,
): Promise<Page> {
  const extensionPrefix = `chrome-extension://${extensionId}`
  const deadline = Date.now() + AUTO_OPENED_TAB_TIMEOUT_MS

  while (Date.now() < deadline) {
    const page = context
      .pages()
      .find(p => p.url().startsWith(extensionPrefix) && !p.isClosed())
    if (page) return page
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
  }

  const page = await context.newPage()
  await page.goto(`${extensionPrefix}/home.html`)
  return page
}
