import { createAppJSONLD, createJSONLD } from '@status-im/components'

import {
  SITE_DESCRIPTION,
  SITE_LOGO_URL,
  SITE_NAME,
  SITE_URL,
} from '~/config/site'

import type {
  ArticleSchema,
  BreadcrumbListSchema,
  JSONLDSchema,
  OrganizationSchema,
  SoftwareApplicationSchema,
  WebPageSchema,
  WebSiteSchema,
} from '@status-im/components'

type ArticleAuthor = NonNullable<ArticleSchema['author']>

/**
 * An article that can also say which page it is the main content of, carry
 * more than one author, and be the more specific `TechArticle`.
 */
export type PageArticleSchema = Omit<ArticleSchema, '@type' | 'author'> & {
  '@type': 'Article' | 'TechArticle'
  author?: ArticleAuthor | ArticleAuthor[]
  mainEntityOfPage?: {
    '@type': 'WebPage'
    '@id': string
  }
}

/** A page whose main content is a list of other pages. */
export type CollectionPageSchema = Omit<WebPageSchema, '@type'> & {
  '@type': 'CollectionPage'
}

/** A page about one person or organisation, such as an author archive. */
export type ProfilePageSchema = {
  '@context': 'https://schema.org'
  '@type': 'ProfilePage'
  url: string
  mainEntity: {
    '@type': 'Person' | 'Organization'
    name: string
    url?: string
    image?: string
    description?: string
  }
}

export type PricedSoftwareApplicationSchema = SoftwareApplicationSchema & {
  offers: {
    '@type': 'Offer'
    price: string
    priceCurrency: string
  }
}

/** Everything this app emits: the shared schemas plus the ones above. */
export type AppJSONLDSchema =
  | JSONLDSchema
  | PageArticleSchema
  | CollectionPageSchema
  | ProfilePageSchema
  | PricedSoftwareApplicationSchema

/**
 * Status organization social media links
 */
const STATUS_SOCIAL_LINKS: string[] = [
  'https://x.com/ethstatus',
  'https://github.com/status-im',
  'https://www.youtube.com/@Statusim',
]

/**
 * Create JSON-LD schema generators with Status.app defaults
 */
const baseJsonLD = createJSONLD({
  defaultSiteUrl: SITE_URL,
  defaultSocialLinks: STATUS_SOCIAL_LINKS,
})
const appJsonLD = createAppJSONLD()

type BaseArticleConfig = Parameters<typeof baseJsonLD.article>[0]
type ArticleAuthorConfig = NonNullable<BaseArticleConfig['author']>

type ArticleConfig = Omit<BaseArticleConfig, 'author'> & {
  author?: ArticleAuthorConfig | ArticleAuthorConfig[]
  /** Absolute URL of the page the article is the main content of. */
  url?: string
  type?: PageArticleSchema['@type']
}

type SoftwareApplicationConfig = Parameters<
  typeof appJsonLD.softwareApplication
>[0] & {
  /** What the app costs. Google reads the price from an `Offer`. */
  price: string
  priceCurrency: string
}

/**
 * JSON-LD schema generators with app-specific defaults
 */
export const jsonLD = {
  ...baseJsonLD,
  webpage: appJsonLD.webpage,
  article: (config: ArticleConfig): PageArticleSchema => {
    const { author, url, type = 'Article', ...rest } = config
    const authors = author === undefined ? [] : [author].flat()
    const schema = baseJsonLD.article({ ...rest, author: authors[0] })

    return {
      ...schema,
      '@type': type,
      // The shared generator takes one author; a longer list replaces it.
      ...(authors.length > 1 && {
        author: authors.map(
          one => baseJsonLD.article({ headline: '', author: one }).author!
        ),
      }),
      ...(url && { mainEntityOfPage: { '@type': 'WebPage', '@id': url } }),
    }
  },
  collectionPage: (
    config: Parameters<typeof appJsonLD.webpage>[0]
  ): CollectionPageSchema => ({
    ...appJsonLD.webpage(config),
    '@type': 'CollectionPage',
  }),
  profilePage: (config: {
    url: string
    mainEntity: ProfilePageSchema['mainEntity']
  }): ProfilePageSchema => ({
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: config.url,
    mainEntity: config.mainEntity,
  }),
  softwareApplication: (
    config: SoftwareApplicationConfig
  ): PricedSoftwareApplicationSchema => {
    const { price, priceCurrency, ...rest } = config

    return {
      ...appJsonLD.softwareApplication(rest),
      offers: { '@type': 'Offer', price, priceCurrency },
    }
  },
  /**
   * The Status organization, identical on every page that declares it.
   *
   * It takes no arguments on purpose. Callers used to pass the current page's
   * meta description, which made Google read `/keycard` as saying the Status
   * organization *is* "A secure contactless hardware wallet". Page-level copy
   * belongs on the `WebPage` node.
   */
  organization: () =>
    baseJsonLD.organization({
      name: SITE_NAME,
      url: SITE_URL,
      logo: SITE_LOGO_URL,
      description: SITE_DESCRIPTION,
    }),
  website: (config?: {
    description?: string
    searchUrl?: string
    name?: string
    url?: string
  }) =>
    baseJsonLD.website({
      name: config?.name ?? SITE_NAME,
      url: config?.url ?? SITE_URL,
      description: config?.description,
      searchUrl: config?.searchUrl,
    }),
}

/**
 * Re-export types for convenience
 */
export type {
  ArticleSchema,
  BreadcrumbListSchema,
  JSONLDSchema,
  OrganizationSchema,
  WebPageSchema,
  WebSiteSchema,
}

type JSONLDScriptProps = {
  schema: AppJSONLDSchema | AppJSONLDSchema[]
}

/**
 * The text of a JSON-LD script tag, indented as the shared `JSONLDScript`
 * writes it.
 *
 * `<` is written as its escape so that no value can close the tag early. Post
 * titles, tag descriptions and author profiles all come from the CMS. A JSON
 * parser reads the escape back as the same character.
 */
export function serializeJSONLD(schema: AppJSONLDSchema): string {
  return JSON.stringify(schema, null, 2).replace(/</g, '\\u003c')
}

/**
 * Injects JSON-LD structured data into the page.
 * Usage: <JSONLDScript schema={jsonLD.article({...})} />
 */
export function JSONLDScript({ schema }: JSONLDScriptProps) {
  const schemas = [schema].flat()

  return (
    <>
      {schemas.map((one, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJSONLD(one) }}
        />
      ))}
    </>
  )
}
