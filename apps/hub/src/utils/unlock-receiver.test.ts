import {
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  parseAbi,
} from 'viem'
import { describe, expect, test } from 'vitest'

import { resolveUnlockReceiver } from './unlock-receiver'

import type { UnlockReceiverClient } from './unlock-receiver'
import type { Address } from 'viem'

const VAULT: Address = '0xb223cA53A53A5931426b601Fa01ED2425D8540fB'
const OWNER: Address = '0x00000000000000000000000000000000000000d1'
const SOMEONE_ELSE: Address = '0x00000000000000000000000000000000000000e1'
const RECEIVER: Address = '0x00000000000000000000000000000000000000a1'
const EARLIER_RECEIVER: Address = '0x00000000000000000000000000000000000000a2'
const THEIR_RECEIVER: Address = '0x00000000000000000000000000000000000000a3'

/** Linea mainnet's height when its provider started refusing the hub's query. */
const CHAIN_HEAD = 32_909_069n

/** The widest block range Infura and Alchemy take in one eth_getLogs. */
const PROVIDER_LOG_RANGE = 10_000n

/** How many requests one token of the RPC proxy is good for. */
const PROXY_TOKEN_REQUESTS = 100

const GENESIS_TIME = 1_689_000_000n

type Unlock = {
  block: bigint
  owner: Address
  receiver: Address
  logIndex?: number
}

type Chain = {
  head?: bigint
  timestampOf?: (block: bigint) => bigint
  unlocks?: Unlock[]
  /** Replaces the vault's own answer to lastWithdrawalTime. */
  lastWithdrawalTime?: () => Promise<bigint>
}

const everyTwoSeconds = (block: bigint) => GENESIS_TIME + block * 2n

/**
 * A chain behind a provider that, like Infura and Alchemy, refuses to scan
 * more than 10,000 blocks of logs in one request.
 */
function chain({
  head = CHAIN_HEAD,
  timestampOf = everyTwoSeconds,
  unlocks = [],
  lastWithdrawalTime,
}: Chain = {}) {
  const calls = { readContract: 0, getBlock: 0, getLogs: 0 }
  const sameAddress = (a: Address, b: Address) =>
    a.toLowerCase() === b.toLowerCase()
  const blockOf = (tag: bigint | 'earliest' | 'latest' | undefined) =>
    tag === 'earliest' ? 0n : tag === 'latest' || tag === undefined ? head : tag

  const client = {
    async readContract({ args }: { args: [Address] }) {
      calls.readContract++
      if (lastWithdrawalTime) return lastWithdrawalTime()

      const blocks = unlocks
        .filter(unlock => sameAddress(unlock.owner, args[0]))
        .map(unlock => unlock.block)
      if (blocks.length === 0) return 0n
      return timestampOf(blocks.reduce((a, b) => (a > b ? a : b)))
    },

    async getBlock({ blockNumber }: { blockNumber?: bigint } = {}) {
      calls.getBlock++
      const number = blockNumber ?? head
      if (number < 0n || number > head) {
        throw new Error(`block ${number} not found`)
      }
      return { number, timestamp: timestampOf(number) }
    },

    async getLogs({
      args,
      fromBlock,
      toBlock,
    }: {
      args: { owner: Address }
      fromBlock?: bigint | 'earliest' | 'latest'
      toBlock?: bigint | 'earliest' | 'latest'
    }) {
      calls.getLogs++
      const from = blockOf(fromBlock)
      const to = blockOf(toBlock)
      if (to - from > PROVIDER_LOG_RANGE) {
        throw new Error(
          `range ${to - from} exceeds limit of ${PROVIDER_LOG_RANGE}`
        )
      }

      return unlocks
        .filter(
          unlock =>
            sameAddress(unlock.owner, args.owner) &&
            unlock.block >= from &&
            unlock.block <= to
        )
        .map(unlock => ({
          blockNumber: unlock.block,
          logIndex: unlock.logIndex ?? 0,
          args: {
            sender: unlock.owner,
            receiver: unlock.receiver,
            owner: unlock.owner,
            assets: 1n,
            shares: 1n,
          },
        }))
    },
  }

  return {
    calls,
    resolve: () =>
      resolveUnlockReceiver({
        client: client as unknown as UnlockReceiverClient,
        vault: VAULT,
        owner: OWNER,
      }),
  }
}

describe('resolveUnlockReceiver', () => {
  test('settles a depositor who never unlocked with one contract read', async () => {
    const { resolve, calls } = chain()

    await expect(resolve()).resolves.toBeNull()
    expect(calls).toEqual({ readContract: 1, getBlock: 0, getLogs: 0 })
  })

  test('finds the receiver on a chain longer than one log query may scan', async () => {
    const { resolve } = chain({
      unlocks: [{ block: 30_000_000n, owner: OWNER, receiver: RECEIVER }],
    })

    await expect(resolve()).resolves.toBe(RECEIVER)
  })

  test('takes the most recent of several unlocks', async () => {
    const { resolve } = chain({
      unlocks: [
        { block: 27_000_000n, owner: OWNER, receiver: EARLIER_RECEIVER },
        { block: 31_500_000n, owner: OWNER, receiver: RECEIVER },
      ],
    })

    await expect(resolve()).resolves.toBe(RECEIVER)
  })

  test("leaves other depositors' unlocks out", async () => {
    const { resolve } = chain({
      unlocks: [
        { block: 30_000_000n, owner: OWNER, receiver: RECEIVER, logIndex: 3 },
        {
          block: 30_000_000n,
          owner: SOMEONE_ELSE,
          receiver: THEIR_RECEIVER,
          logIndex: 7,
        },
        { block: 30_000_400n, owner: SOMEONE_ELSE, receiver: THEIR_RECEIVER },
      ],
    })

    await expect(resolve()).resolves.toBe(RECEIVER)
  })

  test('finds an unlock made in the newest block', async () => {
    const { resolve } = chain({
      unlocks: [{ block: CHAIN_HEAD, owner: OWNER, receiver: RECEIVER }],
    })

    await expect(resolve()).resolves.toBe(RECEIVER)
  })

  test("stays within one proxy token when block times changed over the chain's life", async () => {
    const slowBlocks = 20_000_000n
    const { resolve, calls } = chain({
      timestampOf: block =>
        block < slowBlocks
          ? GENESIS_TIME + block * 12n
          : GENESIS_TIME + slowBlocks * 12n + (block - slowBlocks) * 2n,
      unlocks: [{ block: 26_111_820n, owner: OWNER, receiver: RECEIVER }],
    })

    await expect(resolve()).resolves.toBe(RECEIVER)
    expect(
      calls.readContract + calls.getBlock + calls.getLogs
    ).toBeLessThanOrEqual(PROXY_TOKEN_REQUESTS / 2)
  })

  test('finds the unlock among blocks that share its timestamp', async () => {
    const { resolve } = chain({
      timestampOf: block => GENESIS_TIME + block / 4n,
      unlocks: [{ block: 30_000_003n, owner: OWNER, receiver: RECEIVER }],
    })

    await expect(resolve()).resolves.toBe(RECEIVER)
  })

  test('treats a contract without lastWithdrawalTime as never unlocked', async () => {
    const abi = parseAbi([
      'function lastWithdrawalTime(address owner) view returns (uint256)',
    ])
    const { resolve, calls } = chain({
      lastWithdrawalTime: async () => {
        throw new ContractFunctionExecutionError(
          new ContractFunctionRevertedError({
            abi,
            functionName: 'lastWithdrawalTime',
          }),
          {
            abi,
            functionName: 'lastWithdrawalTime',
            args: [OWNER],
            contractAddress: VAULT,
          }
        )
      },
    })

    await expect(resolve()).resolves.toBeNull()
    expect(calls.getLogs).toBe(0)
  })

  test('does not take a failed read for "never unlocked"', async () => {
    const { resolve } = chain({
      lastWithdrawalTime: async () => {
        throw new Error('fetch failed')
      },
    })

    await expect(resolve()).rejects.toThrow('fetch failed')
  })
})
