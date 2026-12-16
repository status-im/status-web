import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  parseAbi,
  parseAbiItem,
} from 'viem'

import type { Address, PublicClient } from 'viem'

const WITHDRAW_EVENT = parseAbiItem(
  'event Withdraw(address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares)'
)

const LAST_WITHDRAWAL_TIME_ABI = parseAbi([
  'function lastWithdrawalTime(address owner) view returns (uint256)',
])

/**
 * How many blocks after the first one stamped with the unlock's time are
 * searched for its event. Blocks may share a timestamp, so the unlock can sit
 * a few blocks further on. Providers refuse eth_getLogs over more than 10,000
 * blocks; this stays far below that.
 */
const LOG_WINDOW = 1_000n

export type UnlockReceiverClient = Pick<
  PublicClient,
  'readContract' | 'getBlock' | 'getLogs'
>

type BlockPoint = { number: bigint; timestamp: bigint }

/**
 * Resolves the receiver of the depositor's most recent unlock from a vault.
 * Returns null if the depositor has never unlocked from it.
 *
 * The vault keeps the time of each depositor's last `withdraw`, so one read
 * settles everyone who has not unlocked. For the others that time leads to
 * the block of the unlock, and only the blocks next to it are searched for
 * the Withdraw event. Scanning the vault's whole history is not an option:
 * providers refuse eth_getLogs over more than 10,000 blocks.
 */
export async function resolveUnlockReceiver({
  client,
  vault,
  owner,
}: {
  client: UnlockReceiverClient
  vault: Address
  owner: Address
}): Promise<Address | null> {
  const unlockedAt = await readLastWithdrawalTime(client, vault, owner)
  if (unlockedAt === 0n) return null

  const head = await client.getBlock()
  const fromBlock = await findFirstBlockAt(client, unlockedAt, head)
  if (fromBlock === null) return null

  const lastBlock = fromBlock + LOG_WINDOW
  const logs = await client.getLogs({
    address: vault,
    event: WITHDRAW_EVENT,
    args: { owner },
    fromBlock,
    toBlock: lastBlock < head.number ? lastBlock : head.number,
  })

  if (logs.length === 0) return null

  const latest = logs.reduce((acc, log) => {
    if (log.blockNumber > acc.blockNumber) return log
    if (log.blockNumber === acc.blockNumber && log.logIndex > acc.logIndex)
      return log
    return acc
  })

  return latest.args.receiver ?? null
}

/**
 * The time of the depositor's last `withdraw`, or 0 if there was none. A
 * contract that has no such function (the GUSD depositor) reverts, which
 * also means there is no unlock to look for.
 */
async function readLastWithdrawalTime(
  client: UnlockReceiverClient,
  vault: Address,
  owner: Address
): Promise<bigint> {
  try {
    return await client.readContract({
      address: vault,
      abi: LAST_WITHDRAWAL_TIME_ABI,
      functionName: 'lastWithdrawalTime',
      args: [owner],
    })
  } catch (error) {
    if (isContractRevert(error)) return 0n
    throw error
  }
}

function isContractRevert(error: unknown): boolean {
  if (!(error instanceof BaseError)) return false

  return (
    error.walk(
      cause =>
        cause instanceof ContractFunctionRevertedError ||
        cause instanceof ContractFunctionZeroDataError
    ) !== null
  )
}

/**
 * The first block whose timestamp is not earlier than `timestamp`, or null if
 * the chain has not reached that time yet.
 *
 * Block timestamps never decrease, so the block is found by narrowing a range
 * of blocks. Guessing the block from the timestamps at both ends gets there in
 * a handful of requests while blocks come at a steady pace; every other step
 * halves the range instead, which bounds the search when they do not.
 */
async function findFirstBlockAt(
  client: UnlockReceiverClient,
  timestamp: bigint,
  head: BlockPoint
): Promise<bigint | null> {
  if (head.timestamp < timestamp) return null

  const genesis = await client.getBlock({ blockNumber: 0n })
  if (genesis.timestamp >= timestamp) return genesis.number

  // Invariant: low.timestamp < timestamp <= high.timestamp
  let low: BlockPoint = genesis
  let high: BlockPoint = head
  let halve = false

  while (high.number - low.number > 1n) {
    const span = high.number - low.number
    const guess = halve
      ? low.number + span / 2n
      : low.number +
        (span * (timestamp - low.timestamp)) / (high.timestamp - low.timestamp)
    const blockNumber =
      guess <= low.number
        ? low.number + 1n
        : guess >= high.number
          ? high.number - 1n
          : guess

    const block = await client.getBlock({ blockNumber })
    if (block.timestamp < timestamp) low = block
    else high = block
    halve = !halve
  }

  return high.number
}
