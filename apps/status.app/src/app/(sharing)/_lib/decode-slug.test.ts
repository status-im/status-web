import {
  decodeChannelURLData,
  decodeCommunityURLData,
  decodeUserURLData,
} from '@status-im/js/encode-url-data'
import { describe, expect, it } from 'vitest'

import { decodeSlug, getHashRedirectPath } from './decode-slug'

const fuzzerSlugs = [
  'Ow==',
  'abc',
  '%E0%A4%A',
  '<b>x</b>',
  'https%3A%2F%2Fevil.com',
  'a'.repeat(600),
  '*',
]

const realSlugs = [
  'zQ3shvhVSoakCEk7WzRNYMTgeasvofYCM8idhv77BhL15GNDu',
  '0x04ee98f7fefeaf6f8d3cf971b9d4dc7f59a01aee954b852965ad1868ab1fcaf43886432174f5ff3cbe4352caf3b87d6c72c485af79486b9bc0898ce741902461d5',
  'G-EAAOT_v5_Lpqi7oJ-BSxsl9fu1LOEdH-jQBlQ6OWDv2AoLKA1qoWcWeLoxLMU3OXWiGXjbAzFrIbO1RFaKUYyTpYP2A6a7Xdr1fz5eJW-ZqwrVlojdAp7OaXo6HxPDrqUDQoHj9nxAnoq26J-r-VHXAB3uu9MW0HZ99SuazlArCu0UkCbGXD9S0P7Erpn6gYIBMWWdqOTHCfzodER5rjLlGDTjphKpCzOVFGSdJxUDsSTSFFZUZWnKKAo',
  'G4IAAMSQtb0plog3aGbr3kiaX8QaIRWccuAQBpIk2AKwQ3JP2ZSiGJX9W_qREvcstbIqRtbLtUC4UCRVblgwLWME_w29wjJh5F1aJjCS6GhXeEZILWhpukLnITyrWOHxSJ0cKwe_vRKXK2Rnj__khJ_uTofT_Tij91Qf%5C',
  'G1EAAMTyFm0fBflGtiFYF5IgNAQzPiCADTgBCjTjlZ_tpjItNSiTKjz7Bvw2VF7r7XG_tFRcPsgFyoCnHC2MDzF5Bw==',
  'G00AAMRoc51ISH8d2BZpMytFzGADDhyyQPFhGDbGzhUEmx0S0zAYka3PvE8QFlPqDHqx19ue7McGDkeFhR-6pnZWf6Q9xR-6s9fD1DZSAg==',
  'g4maagtq3d',
  'iwSACghxb3FvYm9sbwM=',
]

describe('decodeSlug', () => {
  it.each([...fuzzerSlugs, ...realSlugs])('does not throw on %s', slug => {
    for (const decode of [
      decodeCommunityURLData,
      decodeChannelURLData,
      decodeUserURLData,
    ]) {
      expect(() => decodeSlug(slug, decode)).not.toThrow()
    }
  })

  it.each(fuzzerSlugs)('returns null data for %s', slug => {
    expect(decodeSlug(slug, decodeUserURLData)).toEqual({
      encodedData: null,
      decodedData: null,
    })
  })

  it('strips a trailing backslash before decoding', () => {
    const { encodedData, decodedData } = decodeSlug(
      realSlugs[3]!,
      decodeCommunityURLData
    )

    expect(encodedData?.endsWith('\\')).toBe(false)
    expect(decodedData?.displayName).toBe('Status')
  })
})

describe('getHashRedirectPath', () => {
  it('redirects a chat key in the path to the hash', () => {
    expect(getHashRedirectPath(realSlugs[0]!, 'profile')).toBe(
      `/u#${realSlugs[0]}`
    )
    expect(getHashRedirectPath(realSlugs[0]!, 'community')).toBe(
      `/c#${realSlugs[0]}`
    )
  })

  it('redirects an uncompressed key to the hash', () => {
    expect(getHashRedirectPath(realSlugs[1]!, 'profile')).toBe(
      `/u#${realSlugs[1]}`
    )
  })

  it('redirects an ENS name to the hash', () => {
    expect(getHashRedirectPath('vitalik.eth', 'profile')).toBe('/u#vitalik.eth')
  })

  it.each([...fuzzerSlugs, 'x.eth/../a'])('does not redirect %s', slug => {
    expect(getHashRedirectPath(slug, 'profile')).toBeNull()
  })
})
