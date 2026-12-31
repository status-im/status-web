import { Avatar } from '@status-im/components'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

import { JSONLDScript } from '~/utils/json-ld'
import { Body } from '~components/body'
import { Breadcrumbs } from '~components/breadcrumbs'
import { getPostsByAuthorSlug } from '~website/_lib/ghost'
import { buildAuthorProfileStructuredData } from '~website/blog/_utils/structured-data'

import { BlogPager } from './blog-pager'
import { PostGrid } from './post-grid'

type Props = {
  slug: string
  page: number
}

/**
 * An author archive, shared by `/blog/author/[slug]` and its `/page/[page]`
 * continuations. All pages use server-rendered grids and pagination links.
 */
export async function AuthorArchive(props: Props) {
  const { slug, page } = props

  const t = await getTranslations('blog')
  const response = await getPostsByAuthorSlug(slug, page)

  if (!response) {
    notFound()
  }

  const { posts, author, meta } = response
  const name = author.name ?? author.slug
  const basePath = `/blog/author/${author.slug}`

  return (
    <Body>
      {/* Later pages continue the list; the first one is the profile. */}
      {page === 1 && (
        <JSONLDScript schema={buildAuthorProfileStructuredData(author)} />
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
          <div className="mb-4">
            <Avatar
              type="user"
              size="56"
              name={name}
              src={author.profile_image ?? undefined}
            />
          </div>

          <div className="mb-12 grid gap-2">
            <h1 className="text-40 font-bold lg:text-64">{name}</h1>
            {author.meta_description && (
              <p className="text-40 font-bold text-neutral-50 lg:text-64">
                {author.meta_description}
              </p>
            )}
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
