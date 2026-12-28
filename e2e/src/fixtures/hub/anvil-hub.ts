import { CHAIN_ID_LINEA, CHAIN_ID_MAINNET } from '@constants/chain-ids.js'
import {
  KNOWN_LINEA_HOSTS,
  KNOWN_LINEA_PATHS,
  KNOWN_MAINNET_HOSTS,
  KNOWN_MAINNET_PATHS,
} from '@constants/rpc-hosts.js'

import type { BrowserContext, Page } from '@playwright/test'

const MAX_CHAIN_ID_PROBE_ATTEMPTS = 2
const HUB_PAGE_LOAD_TIMEOUT_MS = 60_000
const MOCK_GAS_ESTIMATE_HEX = '0x989680'

export async function routeHubRpcToAnvil(
  context: BrowserContext,
  mainnetRpc: string,
  lineaRpc: string,
): Promise<void> {
  // Context-level route: intercept Hub's own RPC calls (wagmi http transports).
  // MetaMask SW requests are handled by Layer 1 (file-level fetch patch).
  //
  // Chain discovery: 1) ?chainId= query param, 2) path/hostname lookup,
  // 3) eth_chainId probe. Path is checked before hostname because the puzzle-auth
  // proxy (snt.eth-rpc.status.im) serves multiple chains under one host.
  // Check Linea FIRST — 'linea-mainnet.infura.io' contains 'mainnet.infura.io'.
  const getChainIdFromUrl = (url: string): number | null => {
    try {
      const parsed = new URL(url)
      const { hostname, pathname } = parsed
      if (KNOWN_LINEA_PATHS.some(p => pathname.includes(p)))
        return CHAIN_ID_LINEA
      if (KNOWN_MAINNET_PATHS.some(p => pathname.includes(p)))
        return CHAIN_ID_MAINNET
      if (KNOWN_LINEA_HOSTS.some(h => hostname.includes(h)))
        return CHAIN_ID_LINEA
      if (KNOWN_MAINNET_HOSTS.some(h => hostname.includes(h)))
        return CHAIN_ID_MAINNET
    } catch {
      // ignore URL parsing errors
    }
    return null
  }

  const rpcRedirectCache = new Map<string, string | null>()
  const txReceiptMethodPattern = /"method"\s*:\s*"eth_getTransactionReceipt"/

  const hasNonNullRpcResult = (responseBody: string): boolean => {
    try {
      const parsed = JSON.parse(responseBody) as
        | { result?: unknown }
        | Array<{ result?: unknown }>
      if (Array.isArray(parsed)) {
        return parsed.some(
          item => item && item.result !== null && item.result !== undefined,
        )
      }
      return parsed.result !== null && parsed.result !== undefined
    } catch {
      return false
    }
  }

  const forwardRpcToAnvil = async (anvilUrl: string, body: string) => {
    const res = await fetch(anvilUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
    return {
      status: res.status,
      body: await res.text(),
    }
  }

  await context.route('**/*', async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()

    const postData = request.postData()
    if (!postData?.includes('"jsonrpc"')) return route.continue()
    if (postData.includes('"method":"linea_')) return route.continue()

    if (postData.includes('"method":"eth_estimateGas"')) {
      const idMatch = postData.match(/"id"\s*:\s*(\d+)/)
      const id = idMatch ? idMatch[1] : '1'
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: `{"jsonrpc":"2.0","id":${id},"result":"${MOCK_GAS_ESTIMATE_HEX}"}`,
      })
    }

    const url = request.url()
    if (url.startsWith('chrome-extension:') || url.includes('localhost')) {
      return route.continue()
    }

    if (!rpcRedirectCache.has(url)) {
      const chainIdParam = new URL(url).searchParams.get('chainId')
      if (chainIdParam) {
        const chainId = Number(chainIdParam)
        if (chainId === CHAIN_ID_MAINNET) rpcRedirectCache.set(url, mainnetRpc)
        else if (chainId === CHAIN_ID_LINEA) rpcRedirectCache.set(url, lineaRpc)
        else rpcRedirectCache.set(url, null)
      } else {
        const knownChainId = getChainIdFromUrl(url)
        if (knownChainId !== null) {
          if (knownChainId === CHAIN_ID_MAINNET)
            rpcRedirectCache.set(url, mainnetRpc)
          else if (knownChainId === CHAIN_ID_LINEA)
            rpcRedirectCache.set(url, lineaRpc)
          else rpcRedirectCache.set(url, null)
        } else {
          let probeResult: string | null = null
          for (
            let attempt = 0;
            attempt < MAX_CHAIN_ID_PROBE_ATTEMPTS;
            attempt++
          ) {
            try {
              const probe = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jsonrpc: '2.0',
                  method: 'eth_chainId',
                  params: [],
                  id: 1,
                }),
              })
              const json = (await probe.json()) as { result: string }
              const chainId = parseInt(json.result, 16)
              if (chainId === CHAIN_ID_MAINNET) probeResult = mainnetRpc
              else if (chainId === CHAIN_ID_LINEA) probeResult = lineaRpc
              break
            } catch (err) {
              if (attempt === 0) {
                console.warn(
                  `[anvil-intercept] Probe attempt 1 failed for ${url}, retrying...`,
                )
                await new Promise(r => setTimeout(r, 500))
              } else {
                console.warn(
                  `[anvil-intercept] Probe failed permanently for ${url}: ${err}`,
                )
              }
            }
          }
          rpcRedirectCache.set(url, probeResult)
        }
      }
    }

    const anvilUrl = rpcRedirectCache.get(url)
    if (!anvilUrl) {
      // Diagnostic: unmocked JSON-RPC is forwarded to the real network.
      // Useful to identify which call MetaMask/Hub is stuck on when a
      // confirmation popup never becomes confirmable (WETH debug).
      const methodMatch = postData.match(/"method"\s*:\s*"([^"]+)"/)
      const method = methodMatch ? methodMatch[1] : '?'
      console.log(`[anvil-intercept] passthrough method=${method} url=${url}`)
      return route.continue()
    }

    // Receipt requests may hit the wrong fork after network switches —
    // try both forks before returning null
    const isTxReceiptRequest = txReceiptMethodPattern.test(postData)
    const fallbackAnvilUrl = anvilUrl === lineaRpc ? mainnetRpc : lineaRpc

    try {
      const primary = await forwardRpcToAnvil(anvilUrl, postData)

      if (!isTxReceiptRequest) {
        return route.fulfill({
          status: primary.status,
          contentType: 'application/json',
          body: primary.body,
        })
      }

      if (primary.status === 200 && hasNonNullRpcResult(primary.body)) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: primary.body,
        })
      }

      const fallback = await forwardRpcToAnvil(fallbackAnvilUrl, postData)
      if (fallback.status === 200 && hasNonNullRpcResult(fallback.body)) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: fallback.body,
        })
      }

      return route.fulfill({
        status: primary.status,
        contentType: 'application/json',
        body: primary.body,
      })
    } catch {
      return route.abort('connectionrefused')
    }
  })
}

export async function openHubPage(
  context: BrowserContext,
  url: string,
): Promise<Page> {
  const page = await context.newPage()

  // Block wallet_addEthereumChain BEFORE navigation.
  // addInitScript runs before any page script, eliminating the race
  // where the Hub fires addEthereumChain before a post-goto evaluate().
  await page.addInitScript(() => {
    const startedAt = Date.now()
    const id = setInterval(() => {
      const eth = (window as any).ethereum
      if (eth) {
        const orig = eth.request.bind(eth)
        eth.request = async (args: any) => {
          if (args.method === 'wallet_addEthereumChain') {
            console.log('[eth-patch] blocked wallet_addEthereumChain')
            return null
          }
          return orig(args)
        }
      }
      if (eth || Date.now() - startedAt > 5_000) clearInterval(id)
    }, 10)
  })

  page.on('console', msg => {
    const text = msg.text()
    if (text.includes('[eth-patch]') || msg.type() === 'error')
      console.log(`[hub-page][${msg.type()}] ${text}`)
  })
  page.on('pageerror', err => {
    console.log(`[hub-page][pageerror] ${err.message}`)
  })

  const loadStart = Date.now()
  await page.goto(url, {
    waitUntil: 'domcontentloaded',
    timeout: HUB_PAGE_LOAD_TIMEOUT_MS,
  })
  console.log(`[anvil-hub] Hub loaded in ${Date.now() - loadStart}ms`)
  return page
}
