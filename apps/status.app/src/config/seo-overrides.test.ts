import { describe, expect, it } from 'vitest'

import { getSeoOverride, SEO_OVERRIDES } from './seo-overrides'

/** Pages that only lacked a description: their own title must stay. */
const DESCRIPTION_ONLY_PATHS = [
  '/legal/privacy-notice',
  '/help/communities/understand-throwaway-profiles-in-status-web',
  '/help/communities/use-a-throwaway-profile-in-status-web',
  '/help/profile/common-issues-when-the-community-s-control-node-is-offline',
  '/help/wallet/work-with-collectibles',
  '/blog/token-economics-research-sticker-market',
  '/blog/token-economics-ens-usernames',
  '/blog/town-hall-61-july-22-2020',
]

describe('getSeoOverride', () => {
  it('returns undefined for a path without an override', () => {
    expect(getSeoOverride('/blog/a-post-nobody-wrote')).toBeUndefined()
  })

  it('returns both fields for a page that overrides its title', () => {
    const override = getSeoOverride('/legal/privacy-policy')

    expect(override?.title).toBeTruthy()
    expect(override?.description).toBeTruthy()
  })

  it.each(DESCRIPTION_ONLY_PATHS)(
    'describes %s without replacing its title',
    path => {
      const override = getSeoOverride(path)

      expect(override?.description).toBeTruthy()
      expect(override?.title).toBeUndefined()
    }
  )

  it('gives every overridden page a description', () => {
    const missing = Object.entries(SEO_OVERRIDES)
      .filter(([, override]) => !override.description.trim())
      .map(([path]) => path)

    expect(missing).toEqual([])
  })
})
