import { describe, expect, it } from 'vitest'

import {
  getPostArticleMetadata,
  getPostExcerpt,
  getPostSocialImage,
} from './post-metadata'

import type { PostOrPage } from '@tryghost/content-api'

const SITE_URL = 'https://status.app'

function createPost(overrides: Partial<PostOrPage> = {}): PostOrPage {
  return {
    id: 'post',
    slug: 'private-messaging',
    title: 'Private messaging in Status',
    ...overrides,
  } as PostOrPage
}

describe('getPostExcerpt', () => {
  it('prefers the hand-written excerpt over the generated one', () => {
    const post = createPost({
      custom_excerpt: 'How Status protects conversations.',
      excerpt: 'Privacy in messaging is often reduced to a single feature.',
    })

    expect(getPostExcerpt(post)).toBe('How Status protects conversations.')
  })

  it('falls back to the generated excerpt', () => {
    const post = createPost({
      excerpt: 'Privacy in messaging is often reduced to a single feature.',
    })

    expect(getPostExcerpt(post)).toBe(
      'Privacy in messaging is often reduced to a single feature.'
    )
  })

  it('skips the noscript notice of an embedded app', () => {
    const post = createPost({
      excerpt: '\n  You need to enable JavaScript to run this app.\n',
    })

    expect(getPostExcerpt(post)).toBeUndefined()
  })

  it('skips a blank hand-written excerpt and uses the generated one', () => {
    const post = createPost({
      custom_excerpt: '   ',
      excerpt: 'Our core devs discuss hot topics.',
    })

    expect(getPostExcerpt(post)).toBe('Our core devs discuss hot topics.')
  })

  it('returns undefined when the post has no excerpt', () => {
    expect(getPostExcerpt(createPost({ excerpt: '' }))).toBeUndefined()
    expect(getPostExcerpt(createPost())).toBeUndefined()
  })
})

describe('getPostSocialImage', () => {
  it('prefers the image set for social sharing', () => {
    const post = createPost({
      og_image: 'https://our.status.im/content/images/og.png',
      feature_image: 'https://our.status.im/content/images/feature.png',
    })

    expect(getPostSocialImage(post)).toBe(
      'https://our.status.im/content/images/og.png'
    )
  })

  it('falls back to the feature image', () => {
    const post = createPost({
      og_image: null,
      feature_image: 'https://our.status.im/content/images/feature.png',
    })

    expect(getPostSocialImage(post)).toBe(
      'https://our.status.im/content/images/feature.png'
    )
  })

  it('returns undefined when the post has no image', () => {
    const post = createPost({ og_image: null, feature_image: null })

    expect(getPostSocialImage(post)).toBeUndefined()
  })
})

describe('getPostArticleMetadata', () => {
  it('returns the publish and update times as Ghost reports them', () => {
    const post = createPost({
      published_at: '2026-10-08T13:24:09.000+00:00',
      updated_at: '2026-10-08T13:40:42.000+00:00',
    })

    expect(getPostArticleMetadata(post, SITE_URL)).toMatchObject({
      publishedTime: '2026-10-08T13:24:09.000+00:00',
      modifiedTime: '2026-10-08T13:40:42.000+00:00',
    })
  })

  it('uses the publish time when the post was never updated', () => {
    const post = createPost({
      published_at: '2026-10-08T13:24:09.000+00:00',
      updated_at: null,
    })

    expect(getPostArticleMetadata(post, SITE_URL).modifiedTime).toBe(
      '2026-10-08T13:24:09.000+00:00'
    )
  })

  it('links the author to their archive on the blog', () => {
    const post = createPost({
      primary_author: { id: 'a', slug: 'bobby', name: 'Bobby Zalke' },
    })

    expect(getPostArticleMetadata(post, SITE_URL).author).toEqual({
      name: 'Bobby Zalke',
      url: 'https://status.app/blog/author/bobby',
    })
  })

  it('names the author by slug when Ghost has no display name', () => {
    const post = createPost({
      primary_author: { id: 'a', slug: 'bobby' },
    })

    expect(getPostArticleMetadata(post, SITE_URL).author?.name).toBe('bobby')
  })

  it('leaves out what the post does not have', () => {
    expect(getPostArticleMetadata(createPost(), SITE_URL)).toEqual({
      publishedTime: undefined,
      modifiedTime: undefined,
      author: undefined,
    })
  })
})
