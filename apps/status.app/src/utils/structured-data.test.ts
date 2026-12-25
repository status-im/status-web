import { describe, expect, it } from 'vitest'

import {
  buildCollectionPageStructuredData,
  buildHelpDocStructuredData,
  buildSpecDocStructuredData,
  buildStatusAppStructuredData,
} from './structured-data'

const HELP_DOC = {
  title: 'Send crypto to someone',
  raw: '---\nid: 1\n---\n\nSend crypto from your Status Wallet.\n',
  lastEdited: '2026-02-04T08:00:15.000Z',
}

describe('buildHelpDocStructuredData', () => {
  it('links a contributor to their Github profile', () => {
    const [article] = buildHelpDocStructuredData({
      ...HELP_DOC,
      author: 'jorge-campo, cheny0',
    })

    expect(article).toMatchObject({
      '@type': 'Article',
      author: {
        '@type': 'Person',
        name: 'jorge-campo',
        url: 'https://github.com/jorge-campo',
      },
    })
  })

  it.each(['Status', 'status-im', undefined])(
    'credits the organisation when the author is %s',
    author => {
      const [article] = buildHelpDocStructuredData({ ...HELP_DOC, author })

      expect(article).toMatchObject({
        author: {
          '@type': 'Organization',
          name: 'Status',
          url: 'https://status.app',
        },
      })
    }
  )

  it('names the page the article is the main content of', () => {
    const [article] = buildHelpDocStructuredData({
      ...HELP_DOC,
      path: '/help/wallet/send-crypto-to-someone',
    })

    expect(article).toMatchObject({
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': 'https://status.app/help/wallet/send-crypto-to-someone',
      },
    })
  })

  it('leaves the page out when it is not given one', () => {
    const [article] = buildHelpDocStructuredData(HELP_DOC)

    expect(article).not.toHaveProperty('mainEntityOfPage')
  })

  it('keeps the modified date and still declares no publish date', () => {
    const [article] = buildHelpDocStructuredData(HELP_DOC)

    expect(article).toMatchObject({ dateModified: HELP_DOC.lastEdited })
    expect(article).not.toHaveProperty('datePublished')
  })
})

describe('buildSpecDocStructuredData', () => {
  const spec = {
    title: 'Status 1 to 1 Chat',
    raw: '\n## Abstract\n\nThis specification describes how the Status 1-to-1 chat protocol is implemented\non top of the Waku v2 protocol.\n\n## Terminology\n',
    lastEdited: '2026-02-13T04:17:03.000Z',
    authors: ['Aaryamann Challani', 'Andrea Piana'],
    path: '/specs/status-1to1-chat',
  }

  it('describes a spec as a technical article about its own page', () => {
    expect(buildSpecDocStructuredData(spec)).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: 'Status 1 to 1 Chat',
      description:
        'This specification describes how the Status 1-to-1 chat protocol is implemented on top of the Waku v2 protocol.',
      dateModified: '2026-02-13T04:17:03.000Z',
      publisher: { '@type': 'Organization', name: 'Status' },
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': 'https://status.app/specs/status-1to1-chat',
      },
    })
  })

  it('lists every author in the order the spec gives them', () => {
    expect(buildSpecDocStructuredData(spec).author).toEqual([
      { '@type': 'Person', name: 'Aaryamann Challani' },
      { '@type': 'Person', name: 'Andrea Piana' },
    ])
  })

  it('keeps a single author as one node', () => {
    const schema = buildSpecDocStructuredData({
      ...spec,
      authors: ['Szymon Szlachtowicz'],
    })

    expect(schema.author).toEqual({
      '@type': 'Person',
      name: 'Szymon Szlachtowicz',
    })
  })

  it('shortens a long opening paragraph', () => {
    const schema = buildSpecDocStructuredData({
      ...spec,
      raw: `\n## Abstract\n\n${'A long sentence about the protocol. '.repeat(12)}\n`,
    })

    expect(schema.description!.length).toBeLessThanOrEqual(156)
  })

  it('accepts the date as a Date', () => {
    const schema = buildSpecDocStructuredData({
      ...spec,
      lastEdited: new Date('2026-02-13T04:17:03.000Z'),
    })

    expect(schema.dateModified).toBe('2026-02-13T04:17:03.000Z')
  })
})

describe('buildStatusAppStructuredData', () => {
  it('describes Status as a free app on every platform it ships for', () => {
    expect(buildStatusAppStructuredData()).toEqual({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': 'https://status.app/#app',
      name: 'Status',
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'iOS, Android, macOS, Windows, Linux',
      url: 'https://status.app/apps',
      description:
        'The open-source, decentralised wallet and messenger. Own your crypto and chat privately.',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    })
  })
})

describe('buildCollectionPageStructuredData', () => {
  it('describes a listing page', () => {
    expect(
      buildCollectionPageStructuredData({
        name: 'News',
        description: 'Announcements from Status.',
        path: '/blog/tag/news',
      })
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'News',
      description: 'Announcements from Status.',
      url: 'https://status.app/blog/tag/news',
    })
  })

  it('leaves out a description the listing does not have', () => {
    const schema = buildCollectionPageStructuredData({
      name: 'News',
      description: null,
      path: '/blog/tag/news',
    })

    expect(schema).not.toHaveProperty('description')
  })
})
