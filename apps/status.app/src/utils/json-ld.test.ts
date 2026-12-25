import { describe, expect, it } from 'vitest'

import { jsonLD, serializeJSONLD } from './json-ld'

describe('serializeJSONLD', () => {
  it('keeps the indented form the page source has always had', () => {
    const schema = jsonLD.collectionPage({
      name: 'News',
      url: 'https://status.app/blog/tag/news',
    })

    expect(serializeJSONLD(schema)).toBe(JSON.stringify(schema, null, 2))
  })

  it('cannot close the script tag it is written into', () => {
    const schema = jsonLD.collectionPage({
      name: 'News',
      description: '</script><script>alert(1)</script>',
      url: 'https://status.app/blog/tag/news',
    })
    const serialized = serializeJSONLD(schema)

    expect(serialized).not.toContain('<')
    expect(JSON.parse(serialized)).toEqual(schema)
  })
})

describe('jsonLD.article', () => {
  const article = {
    headline: 'Private messaging in Status',
    publisher: { name: 'Status' },
  }

  it('declares no author when it is given none', () => {
    expect(jsonLD.article(article)).not.toHaveProperty('author')
  })

  it('keeps a single author as one node', () => {
    const schema = jsonLD.article({
      ...article,
      author: { name: 'Bobby Zalke', type: 'Person' },
    })

    expect(schema.author).toEqual({ '@type': 'Person', name: 'Bobby Zalke' })
  })

  it('lists several authors in order', () => {
    const schema = jsonLD.article({
      ...article,
      author: [
        { name: 'Bobby Zalke', type: 'Person' },
        { name: 'Status', type: 'Organization', url: 'https://status.app' },
      ],
    })

    expect(schema.author).toEqual([
      { '@type': 'Person', name: 'Bobby Zalke' },
      { '@type': 'Organization', name: 'Status', url: 'https://status.app' },
    ])
  })

  it('is a plain Article unless told otherwise', () => {
    expect(jsonLD.article(article)['@type']).toBe('Article')
    expect(jsonLD.article({ ...article, type: 'TechArticle' })['@type']).toBe(
      'TechArticle'
    )
  })
})
