import { parseAbi, parseAbiItem } from 'viem'

import type { Address, PublicClient } from 'viem'

const WITHDRAW_EVENT = parseAbiItem(
  'event Withdraw(address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares)'
)

const LAST_WITHDRAWAL_TIME = parseAbi([
  'function lastWithdrawalTime(address owner) view returns (uint256)',
])

export type UnlockReceiverClient = Pick<
  PublicClient,
  'readContract' | 'getBlock' | 'getLogs'
>

/**
 * Resolves the receiver of the depositor's most recent unlock from a vault,
 * or null if they never unlocked.
 *
 * The vault keeps the time of each depositor's last `withdraw`. That time
 * leads to the block of the unlock, and only that block is searched for the
 * Withdraw event: providers refuse eth_getLogs over more than 10,000 blocks.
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
  const unlockedAt = await client.readContract({
    address: vault,
    abi: LAST_WITHDRAWAL_TIME,
    functionName: 'lastWithdrawalTime',
    args: [owner],
  })
  if (unlockedAt === 0n) return null

  // Binary search for the block stamped with the time of the unlock
  let block = 0n
  let last = (await client.getBlock()).number
  while (block < last) {
    const middle = (block + last) / 2n
    const { timestamp } = await client.getBlock({ blockNumber: middle })
    if (timestamp < unlockedAt) block = middle + 1n
    else last = middle
  }

  const logs = await client.getLogs({
    address: vault,
    event: WITHDRAW_EVENT,
    args: { owner },
    fromBlock: block,
    toBlock: block,
  })

  return logs.at(-1)?.args.receiver ?? null
}
