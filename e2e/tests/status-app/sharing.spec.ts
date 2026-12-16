import { expect, test } from '@fixtures/site.fixture.js'

const COMMUNITY_SLUG =
  'G4IAAMSQtb0plog3aGbr3kiaX8QaIRWccuAQBpIk2AKwQ3JP2ZSiGJX9W_qREvcstbIqRtbLtUC4UCRVblgwLWME_w29wjJh5F1aJjCS6GhXeEZILWhpukLnITyrWOHxSJ0cKwe_vRKXK2Rnj__khJ_uTofT_Tij91Qf'
const CHAT_KEY = 'zQ3shvhVSoakCEk7WzRNYMTgeasvofYCM8idhv77BhL15GNDu'

const MALFORMED_PATHS = [
  '/c/Ow==',
  '/c/abc',
  '/cc/Ow==',
  '/cc/g4maagtq3d',
  '/u/Ow==',
  '/u/iwSACghxb3FvYm9sbwM=',
  '/m/*',
]

test.describe('status.app share links', () => {
  for (const path of MALFORMED_PATHS) {
    test(
      `${path} does not answer 5xx`,
      { tag: '@status-app' },
      async ({ request }) => {
        const response = await request.get(path, { maxRedirects: 0 })
        expect(response.status()).toBeLessThan(500)
      },
    )
  }

  test(
    'a chat key in the path redirects to the hash URL',
    { tag: '@status-app' },
    async ({ request }) => {
      const response = await request.get(`/u/${CHAT_KEY}`, { maxRedirects: 0 })
      expect(response.status()).toBe(307)
      expect(response.headers()['location']).toMatch(
        new RegExp(`/u#${CHAT_KEY}$`),
      )
    },
  )

  test(
    'a valid community link renders its preview title',
    { tag: '@status-app' },
    async ({ request }) => {
      const response = await request.get(`/c/${COMMUNITY_SLUG}`)
      expect(response.status()).toBe(200)
      expect(await response.text()).toMatch(
        /<title>Join \S.* community in Status<\/title>/,
      )
    },
  )
})
