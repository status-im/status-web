import { cache, type ReactElement } from 'react'

import { Avatar, Text } from '@status-im/components'
import {
  FacebookIcon,
  LinkedinIcon,
  TwitterIcon,
} from '@status-im/icons/social'
import { unstable_cache } from 'next/cache'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import production from 'react/jsx-runtime'
import rehypeParse from 'rehype-parse'
import rehypeReact, { type Options } from 'rehype-react'
import { unified } from 'unified'

import { clientEnv } from '~/config/env.client.mjs'
import { SITE_LOGO_URL, SITE_URL } from '~/config/site'
import { jsonLD, JSONLDScript } from '~/utils/json-ld'
import { Metadata, toMetaDescription } from '~app/_metadata'
import { formatDate } from '~app/_utils/format-time'
import { Body } from '~components/body'
import { Breadcrumbs } from '~components/breadcrumbs'
import { blogComponents } from '~components/content'
import { baseUrl } from '~website/_lib/base-url'
import {
  DISALLOWED_TAGS,
  getPostBySlug,
  getPostsByTagSlug,
} from '~website/_lib/ghost'
import { cacheGhostResult } from '~website/_lib/ghost/cache'
import { PostAuthor } from '~website/blog/_components/post-author'
import { PostCard } from '~website/blog/_components/post-card'
import { PostTag } from '~website/blog/_components/post-tag'
import { getPostFAQItems } from '~website/blog/_utils/faq'
import {
  getPostArticleMetadata,
  getPostExcerpt,
  getPostSocialImage,
} from '~website/blog/_utils/post-metadata'

import type { PostOrPage } from '@tryghost/content-api'

export const revalidate = 3600 // 1 hour
export const dynamicParams = true

// A failed refresh leaves the last successful Ghost post in the Data Cache.
const getCachedBlogPost = unstable_cache(
  async (slug: string) => (await getPostBySlug(slug)) ?? null,
  ['blog-article', clientEnv.NEXT_PUBLIC_GHOST_API_URL],
  { revalidate }
)

// Retry an uncached article sooner than the normal one-hour ISR interval.
const getBlogMaintenance = cacheGhostResult(
  'blog article maintenance',
  async () => null
)

const getBlogPost = cache(async (slug: string) => {
  try {
    return await getCachedBlogPost(slug)
  } catch (error) {
    console.error('Failed to fetch blog article from Ghost:', error)
    return undefined
  }
})

// Generate on demand so a failed article read cannot stop a deployment.
export function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations('blog')
  const slug = (await params).slug
  const post = await getBlogPost(slug)

  if (post === undefined) {
    return Metadata({ title: t('maintenanceTitle') })
  }

  if (!post) {
    return Metadata({
      title: t('postNotFound'),
    })
  }

  const socialImage = getPostSocialImage(post)
  const article = getPostArticleMetadata(post, SITE_URL)

  return Metadata({
    title: post.title!,
    description: toMetaDescription(getPostExcerpt(post)),
    alternates: {
      canonical: `/blog/${slug}`,
    },
    ...(article.author && { authors: [article.author] }),
    openGraph: {
      type: 'article',
      title: post.og_title ?? undefined,
      description: post.og_description ?? undefined,
      publishedTime: article.publishedTime,
      modifiedTime: article.modifiedTime,
      ...(article.author && { authors: [article.author.url] }),
      // Without an image of its own, a post keeps the site-wide one.
      ...(socialImage && { images: [socialImage] }),
    },
  })
}

type Props = {
  params: Promise<{ slug: string }>
}

export default async function BlogDetailPage(props: Props) {
  const { params } = props
  const t = await getTranslations('blog')

  const { slug } = await params
  const post = await getBlogPost(slug)

  if (post === undefined) {
    await getBlogMaintenance()
    redirect(`/blog/maintenance/${encodeURIComponent(slug)}`)
  }

  if (!post) {
    return notFound()
  }

  if (post.primary_tag && DISALLOWED_TAGS.includes(post.primary_tag.slug)) {
    return notFound()
  }

  let relatedPosts: PostOrPage[] = []
  if (post.primary_tag) {
    // The post itself already loaded, so a failure here costs a decorative
    // strip at the bottom of the page. Swallow it rather than 500 the article.
    try {
      const response = await getPostsByTagSlug(post.primary_tag.slug)

      if (response) {
        relatedPosts = response.posts
          .filter(p => p.slug !== post.slug)
          .slice(0, 4)
      }
    } catch (error) {
      console.error('Failed to fetch related posts from Ghost API:', error)
    }
  }

  const rehypeReactOptions: Options = {
    ...production,
    components: blogComponents,
  }

  const { result } = await unified()
    .use(rehypeParse, { fragment: true })
    .use(rehypeReact, rehypeReactOptions)
    .process(post.html!)

  const content = result as ReactElement

  // root
  const breadcrumbs = [
    {
      label: t('breadcrumb'),
      href: '/blog',
    },
    {
      label: post.title!,
      href: `/blog/${post.slug}`,
    },
  ]

  if (post.primary_tag) {
    breadcrumbs.splice(1, 0, {
      label: post.primary_tag.name ?? post.primary_tag.slug,
      href: `/blog/tag/${post.primary_tag.slug}`,
    })
  }

  const author = post.primary_author!
  const tag = post.primary_tag
  const faqItems = getPostFAQItems(
    post.codeinjection_head,
    post.codeinjection_foot
  )

  // const { asPath } = useRouter()
  const asPath = `/blog/${post.slug}`

  const url = `${baseUrl()}${asPath}`
  const shareUrl = encodeURIComponent(url)
  const articleSchema = jsonLD.article({
    headline: post.title!,
    description: post.excerpt ?? undefined,
    image: post.feature_image ?? undefined,
    datePublished: post.published_at ?? undefined,
    dateModified: post.updated_at ?? post.published_at ?? undefined,
    author: {
      name: author.name ?? author.slug,
      type: 'Person',
    },
    publisher: {
      name: 'Status',
      logo: SITE_LOGO_URL,
    },
  })
  const faqSchema =
    faqItems.length > 0
      ? jsonLD.faqPage({
          questions: faqItems.map(item => ({
            question: item.question,
            answer: item.answer,
          })),
        })
      : null

  return (
    <>
      <JSONLDScript
        schema={faqSchema ? [articleSchema, faqSchema] : articleSchema}
      />
      <Body>
        <Breadcrumbs items={breadcrumbs} />

        <div className="container-blog gap-3 pb-6 pt-12 xl:pt-20">
          {tag && <PostTag size="32" tag={tag} asLink />}

          <h1 className="text-40 font-bold xl:text-64">{post.title!}</h1>

          <div className="mt-auto flex h-5 items-center gap-1">
            <PostAuthor author={author} asLink />
            <Text size={15} color="$neutral-50">
              {t('publishedOn', {
                date: formatDate(new Date(post.published_at!)),
              })}
            </Text>
          </div>
        </div>

        {post.feature_image && (
          <div className="mx-auto w-full max-w-[1504px] px-1 py-6 xl:px-6 xl:py-10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.feature_image}
              className="aspect-[374/182] size-full rounded-20 object-cover xl:aspect-[1456/470]"
              alt={post.feature_image_alt ?? ''}
            />
          </div>
        )}

        {/* Content */}
        <div className="root-content container-blog py-6">{content}</div>

        {faqItems.length > 0 && (
          <div className="container-blog py-6">
            <div className="rounded-20 border border-neutral-20 bg-neutral-5 p-5 xl:p-6">
              <h2 className="text-27 font-semibold">{t('faq')}</h2>
              <div className="mt-5 grid gap-4">
                {faqItems.map((item, index) => (
                  <div
                    key={`${item.question}-${index}`}
                    className="rounded-16 border border-neutral-20 bg-white-100 p-4"
                  >
                    <h3 className="text-19 font-semibold">{item.question}</h3>
                    <p className="mt-2 whitespace-pre-line text-15 text-neutral-50">
                      {item.answer}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="container-blog py-6">
          <div className="mb-4 flex flex-row items-center gap-2">
            <Avatar
              type="user"
              size="32"
              name={author.name ?? author.slug}
              src={author.profile_image ?? undefined}
            />
            <div className="flex flex-col">
              <Text size={15} weight="semibold">
                {author.name ?? author.slug}
              </Text>
              <Text size={13} color="$neutral-50">
                {author.meta_description}
              </Text>
            </div>
          </div>

          <div className="flex gap-3">
            <span className="text-13 font-medium text-neutral-50">
              {t('shareArticle')}
            </span>
            <a
              href={`https://twitter.com/intent/tweet?text=${post.title}&url=${shareUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('shareOnTwitter')}
            >
              <TwitterIcon className="text-neutral-50" />
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('shareOnFacebook')}
            >
              <FacebookIcon className="text-neutral-50" />
            </a>
            <a
              href={`https://linkedin.com/sharing/share-offsite/?url=${shareUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('shareOnLinkedIn')}
            >
              <LinkedinIcon className="text-neutral-50" />
            </a>
          </div>
        </div>

        {relatedPosts.length > 0 && (
          <div className="border-t border-neutral-10 bg-neutral-5 pb-[64px] pt-12">
            <div className="container-lg">
              <div className="mb-6">
                <Text size={27} weight="semibold">
                  {t('relatedArticles')}
                </Text>
              </div>

              <div className="grid gap-5 2md:grid-cols-2 xl:grid-cols-4">
                {relatedPosts.map(post => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
            </div>
          </div>
        )}
      </Body>
    </>
  )
}
