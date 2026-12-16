import { deserializePublicKey } from '@status-im/js'

export function decodeSlug<T>(slug: string, decode: (data: string) => T) {
  try {
    const encodedData = decodeURIComponent(slug).replace(
      /[^A-Za-z0-9_\-=]+$/,
      ''
    )

    return { encodedData, decodedData: decode(encodedData) }
  } catch {
    return { encodedData: null, decodedData: null }
  }
}

export function getHashRedirectPath(
  slug: string,
  type: 'community' | 'profile'
) {
  let value: string
  try {
    value = decodeURIComponent(slug)
  } catch {
    return null
  }

  const path = type === 'community' ? '/c' : '/u'

  if (/^[\w-]+(\.[\w-]+)*\.eth$/i.test(value)) {
    return `${path}#${value}`
  }

  try {
    deserializePublicKey(value, { compress: type !== 'profile' })

    return `${path}#${value}`
  } catch {
    return null
  }
}
