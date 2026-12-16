import { parseAbiItem } from 'viem'

import type { Address, PublicClient } from 'viem'

const WITHDRAW_EVENT = parseAbiItem(
  'event Withdraw(address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares)'
)

export type UnlockReceiverClient = Pick<PublicClient, 'getLogs'>

/**
 * Resolves the receiver of the depositor's most recent Withdraw event on a
 * vault. Returns null if the depositor has never unlocked from it.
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
  const logs = await client.getLogs({
    address: vault,
    event: WITHDRAW_EVENT,
    args: { owner },
    fromBlock: 'earliest',
    toBlock: 'latest',
  })

  if (logs.length === 0) return null

  const latest = logs.reduce((acc, log) => {
    if (!acc) return log
    if (log.blockNumber > acc.blockNumber) return log
    if (log.blockNumber === acc.blockNumber && log.logIndex > acc.logIndex)
      return log
    return acc
  })

  return latest.args.receiver ?? null
}
