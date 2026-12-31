import { SITE_LOGO_URL, SITE_NAME, SITE_URL } from '~/config/site'
import { jsonLD } from '~/utils/json-ld'
import { toMetaDescription } from '~app/_metadata'

import type { Author, PostOrPage } from '@tryghost/content-api'
import type { PageArticleSchema, ProfilePageSchema } from '~/utils/json-ld'

/**
 * The Ghost account Status publishes under when a post has no single writer.
 * Its display name is "Us", which says nothing outside the blog.
 */
const STATUS_AUTHOR_SLUG = 'us'
/** Ghost accounts that belong to a team, not to a person. */
const TEAM_AUTHOR_SLUGS = ['peopleops']

type PostAuthor = {
  type: 'Person' | 'Organization'
  name: string
  url: string
}

function getAuthorArchiveUrl(author: Author): string {
  return `${SITE_URL}/blog/author/${author.slug}`
}

/** Who a post is by, as structured data should name them. */
export function getPostAuthor(author: Author): PostAuthor {
  if (author.slug === STATUS_AUTHOR_SLUG) {
    return { type: 'Organization', name: SITE_NAME, url: SITE_URL }
  }

  return {
    type: TEAM_AUTHOR_SLUGS.includes(author.slug) ? 'Organization' : 'Person',
    name: author.name ?? author.slug,
    url: getAuthorArchiveUrl(author),
  }
}

export function buildPostArticleStructuredData(
  post: PostOrPage
): PageArticleSchema {
  return jsonLD.article({
    headline: post.title!,
    // One line at snippet length, as the meta description is built.
    description: toMetaDescription(post.custom_excerpt ?? post.excerpt),
    image: post.feature_image ?? undefined,
    datePublished: post.published_at ?? undefined,
    dateModified: post.updated_at ?? post.published_at ?? undefined,
    author: post.primary_author
      ? getPostAuthor(post.primary_author)
      : undefined,
    publisher: {
      name: SITE_NAME,
      logo: SITE_LOGO_URL,
    },
    url: `${SITE_URL}/blog/${post.slug}`,
  })
}

/** Ghost stores Gravatar images without a scheme. */
function toAbsoluteImageUrl(url: string): string {
  return url.startsWith('//') ? `https:${url}` : url
}

export function buildAuthorProfileStructuredData(
  author: Author
): ProfilePageSchema {
  const { type, name, url } = getPostAuthor(author)
  const description = author.meta_description ?? author.bio

  return jsonLD.profilePage({
    url: getAuthorArchiveUrl(author),
    mainEntity: {
      '@type': type,
      name,
      url,
      ...(author.profile_image && {
        image: toAbsoluteImageUrl(author.profile_image),
      }),
      ...(description && { description }),
    },
  })
}
