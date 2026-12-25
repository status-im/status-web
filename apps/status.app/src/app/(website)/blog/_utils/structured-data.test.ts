import { describe, expect, it } from 'vitest'

import {
  buildAuthorProfileStructuredData,
  buildPostArticleStructuredData,
  getPostAuthor,
} from './structured-data'

import type { Author, PostOrPage } from '@tryghost/content-api'

function createAuthor(overrides: Partial<Author> = {}): Author {
  return { id: 'a', slug: 'bobby', name: 'Bobby Zalke', ...overrides }
}

function createPost(overrides: Partial<PostOrPage> = {}): PostOrPage {
  return {
    id: 'post',
    slug: 'private-messaging',
    title: 'Private messaging in Status',
    excerpt: 'Privacy in messaging\nis often reduced to a single feature.',
    feature_image: 'https://our.status.im/content/images/feature.png',
    published_at: '2026-10-08T13:24:09.000+00:00',
    updated_at: '2026-10-08T13:40:42.000+00:00',
    primary_author: createAuthor(),
    ...overrides,
  } as PostOrPage
}

describe('getPostAuthor', () => {
  it('describes a writer as a person with their archive on the blog', () => {
    expect(getPostAuthor(createAuthor())).toEqual({
      type: 'Person',
      name: 'Bobby Zalke',
      url: 'https://status.app/blog/author/bobby',
    })
  })

  it('names a writer by slug when Ghost has no display name', () => {
    expect(getPostAuthor(createAuthor({ name: undefined })).name).toBe('bobby')
  })

  it('credits the shared "Us" account to the Status organisation', () => {
    expect(getPostAuthor(createAuthor({ slug: 'us', name: 'Us' }))).toEqual({
      type: 'Organization',
      name: 'Status',
      url: 'https://status.app',
    })
  })

  it('describes a team account as an organisation under its own name', () => {
    const author = createAuthor({
      slug: 'peopleops',
      name: 'People Ops @ Status',
    })

    expect(getPostAuthor(author)).toEqual({
      type: 'Organization',
      name: 'People Ops @ Status',
      url: 'https://status.app/blog/author/peopleops',
    })
  })
})

describe('buildPostArticleStructuredData', () => {
  it('describes the post as the main content of its page', () => {
    expect(buildPostArticleStructuredData(createPost())).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'Private messaging in Status',
      description: 'Privacy in messaging is often reduced to a single feature.',
      image: 'https://our.status.im/content/images/feature.png',
      datePublished: '2026-10-08T13:24:09.000+00:00',
      dateModified: '2026-10-08T13:40:42.000+00:00',
      author: {
        '@type': 'Person',
        name: 'Bobby Zalke',
        url: 'https://status.app/blog/author/bobby',
      },
      publisher: {
        '@type': 'Organization',
        name: 'Status',
        logo: { '@type': 'ImageObject', url: 'https://status.app/icon.png' },
      },
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': 'https://status.app/blog/private-messaging',
      },
    })
  })

  it('prefers the hand-written excerpt and keeps it to snippet length', () => {
    const schema = buildPostArticleStructuredData(
      createPost({
        custom_excerpt: 'How Status protects conversations.',
        excerpt: 'Generated. '.repeat(60),
      })
    )

    expect(schema.description).toBe('How Status protects conversations.')
  })

  it('shortens a generated excerpt', () => {
    const schema = buildPostArticleStructuredData(
      createPost({ excerpt: 'A sentence from the post body. '.repeat(20) })
    )

    expect(schema.description!.length).toBeLessThanOrEqual(156)
    expect(schema.description).not.toMatch(/\n/)
  })

  it('uses the publish date when the post was never updated', () => {
    const schema = buildPostArticleStructuredData(
      createPost({ updated_at: null })
    )

    expect(schema.dateModified).toBe('2026-10-08T13:24:09.000+00:00')
  })

  it('leaves out an image the post does not have', () => {
    const schema = buildPostArticleStructuredData(
      createPost({ feature_image: null })
    )

    expect(schema).not.toHaveProperty('image')
  })
})

describe('buildAuthorProfileStructuredData', () => {
  it('describes an author archive as the profile page of a person', () => {
    const author = createAuthor({
      profile_image: '//www.gravatar.com/avatar/abc?s=250',
      meta_description: 'Writes about private messaging.',
    })

    expect(buildAuthorProfileStructuredData(author)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url: 'https://status.app/blog/author/bobby',
      mainEntity: {
        '@type': 'Person',
        name: 'Bobby Zalke',
        url: 'https://status.app/blog/author/bobby',
        image: 'https://www.gravatar.com/avatar/abc?s=250',
        description: 'Writes about private messaging.',
      },
    })
  })

  it('leaves out what Ghost does not have', () => {
    const { mainEntity } = buildAuthorProfileStructuredData(
      createAuthor({ profile_image: null, meta_description: null })
    )

    expect(mainEntity).toEqual({
      '@type': 'Person',
      name: 'Bobby Zalke',
      url: 'https://status.app/blog/author/bobby',
    })
  })

  it('describes the shared "Us" account as the Status organisation', () => {
    const schema = buildAuthorProfileStructuredData(
      createAuthor({ slug: 'us', name: 'Us' })
    )

    expect(schema.url).toBe('https://status.app/blog/author/us')
    expect(schema.mainEntity).toEqual({
      '@type': 'Organization',
      name: 'Status',
      url: 'https://status.app',
    })
  })
})
