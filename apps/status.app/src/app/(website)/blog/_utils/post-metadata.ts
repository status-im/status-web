import type { PostOrPage } from '@tryghost/content-api'

/**
 * Ghost builds `excerpt` from the first text in the post body. For a post that
 * opens with an embedded web app, that text is the app's `<noscript>` notice,
 * which says nothing about the post.
 */
const UNUSABLE_EXCERPT = /you need to enable javascript/i

type PostAuthor = {
  name: string
  url: string
}

type PostArticleMetadata = {
  publishedTime: string | undefined
  modifiedTime: string | undefined
  author: PostAuthor | undefined
}

/**
 * The text a post's meta description is built from, or `undefined` when the
 * post has none worth showing. A hand-written `custom_excerpt` comes first.
 */
export function getPostExcerpt(post: PostOrPage): string | undefined {
  return [post.custom_excerpt, post.excerpt]
    .map(excerpt => excerpt?.trim())
    .find(excerpt => !!excerpt && !UNUSABLE_EXCERPT.test(excerpt))
}

/**
 * The image a post is shared with. `undefined` lets the caller keep the
 * site-wide image instead of shipping a post without one.
 */
export function getPostSocialImage(post: PostOrPage): string | undefined {
  return post.og_image ?? post.feature_image ?? undefined
}

/**
 * What the `article:*` Open Graph tags and the `author` tags need to know
 * about a post.
 */
export function getPostArticleMetadata(
  post: PostOrPage,
  siteUrl: string
): PostArticleMetadata {
  const author = post.primary_author
  const publishedTime = post.published_at ?? undefined

  return {
    publishedTime,
    modifiedTime: post.updated_at ?? publishedTime,
    author: author
      ? {
          name: author.name ?? author.slug,
          url: `${siteUrl}/blog/author/${author.slug}`,
        }
      : undefined,
  }
}
