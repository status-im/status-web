import { expect, test } from '@fixtures/site.fixture.js'

import type { Page } from '@playwright/test'

/** Post links only: `/blog/<slug>`, not pagination, tags or authors. */
function postLinks(page: Page) {
  return page.locator(
    'a[href^="/blog/"]:not([href^="/blog/page/"]):not([href^="/blog/tag/"]):not([href^="/blog/author/"])',
  )
}

test.describe('status.app blog', () => {
  test(
    'the list links to posts that open',
    { tag: '@status-app' },
    async ({ page }) => {
      await page.goto('/blog')
      const first = postLinks(page).first()
      await expect(first).toBeVisible()

      const href = await first.getAttribute('href')
      await page.goto(href!)
      await expect(page.locator('h1').first()).toHaveText(/\S/)
      await expect(page.getByRole('paragraph').first()).toHaveText(/\w+/)
    },
  )

  test('pagination opens page 2', { tag: '@status-app' }, async ({ page }) => {
    await page.goto('/blog')
    // Lazy images keep shifting the grid above the pager, so follow the link
    // instead of clicking it.
    const next = page
      .getByRole('navigation', { name: /blog pages/i })
      .getByRole('link', { name: '2', exact: true })
    await expect(next).toHaveAttribute('href', '/blog/page/2')

    const response = await page.goto('/blog/page/2')
    expect(response?.status()).toBe(200)
    await expect(postLinks(page).first()).toBeVisible()
  })

  test(
    'search finds a post by its title',
    { tag: '@status-app' },
    async ({ page }) => {
      await page.goto('/blog')
      const href = await postLinks(page).first().getAttribute('href')

      await page.goto(href!)
      const query = (await page.locator('h1').first().innerText()).trim()
      expect(query).toMatch(/\S/)

      await page.goto('/blog')
      const searchResponse = page.waitForResponse(response => {
        const url = new URL(response.url())
        return (
          url.pathname === '/api/blog/search' &&
          url.searchParams.get('q') === query
        )
      })
      await page
        .getByRole('searchbox', { name: /search blog posts/i })
        .fill(query)
      expect((await searchResponse).ok()).toBe(true)

      await expect(page).toHaveURL(/[?&]q=/)
      await expect(page.getByRole('status')).toHaveText(/^\d+ results?$/)
      await expect(page.locator(`a[href="${href}"]`).first()).toBeVisible()
    },
  )

  test(
    'the RSS feed lists posts',
    { tag: '@status-app' },
    async ({ request }) => {
      const response = await request.get('/feed.xml')
      expect(response.status()).toBe(200)
      const body = await response.text()
      expect(body).toMatch(/<(rss|feed)\b/)
      expect(body).toMatch(/<(item|entry)>/)
    },
  )
})
