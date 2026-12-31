import { cloneElement } from 'react'

import { Text } from '@status-im/components'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { JSONLDScript } from '~/utils/json-ld'
import { buildCollectionPageStructuredData } from '~/utils/structured-data'
import { Body } from '~components/body'
import { Breadcrumbs } from '~components/breadcrumbs'
import { getPostsByTagSlug } from '~website/_lib/ghost'
import { TAGS } from '~website/blog/_tags'

import { BlogPager } from './blog-pager'
import { PostGrid } from './post-grid'

import type { SLUGS } from '~website/blog/_tags'

type Props = {
  slug: string
  page: number
}

/**
 * A tag archive, shared by `/blog/tag/[slug]` and its `/page/[page]`
 * continuations. All pages use server-rendered grids and pagination links.
 */
export async function TagArchive(props: Props) {
  const { slug, page } = props

  const t = await getTranslations('blog')
  const response = await getPostsByTagSlug(slug, page)

  if (!response) {
    notFound()
  }

  const { posts, tag, meta } = response
  const name = tag.name || tag.slug
  const basePath = `/blog/tag/${tag.slug}`

  return (
    <Body>
      {/* Later pages continue this list; the first one is the collection. */}
      {page === 1 && (
        <JSONLDScript
          schema={buildCollectionPageStructuredData({
            name,
            description: tag.description,
            path: basePath,
          })}
        />
      )}
      <Breadcrumbs
        items={[
          {
            label: t('breadcrumb'),
            href: '/blog',
          },
          {
            label: name,
            href: basePath,
          },
        ]}
      />

      <div className="px-5">
        <div className="mx-auto max-w-[1184px] pb-24 pt-12 lg:pb-32 lg:pt-20">
          {TAGS[tag.slug as SLUGS] && (
            <div className="mb-4">
              {cloneElement(TAGS[tag.slug as SLUGS]!.icon, {
                size: 64,
              })}
            </div>
          )}

          <div className="mb-12 grid gap-2">
            <h1 className="text-40 font-bold tracking-[-.02em] lg:text-64">
              {name}
            </h1>
            {tag.description && <Text size={19}>{tag.description}</Text>}
          </div>

          <PostGrid posts={posts} isLoading={false} />

          <BlogPager
            basePath={basePath}
            currentPage={page}
            totalPages={meta.pagination.pages}
          />
        </div>
      </div>
    </Body>
  )
}
