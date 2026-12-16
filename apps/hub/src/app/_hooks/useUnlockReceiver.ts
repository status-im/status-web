import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient } from 'wagmi'

import { resolveUnlockReceiver } from '~utils/unlock-receiver'

import type { Vault } from '~constants/index'
import type { Address } from 'viem'

/**
 * Resolves the receiver from the depositor's most recent on-chain Withdraw
 * event on this vault. Returns null if the connected address has never
 * unlocked from this vault.
 */
export function useUnlockReceiver({ vault }: { vault: Vault }) {
  const { address } = useAccount()
  const publicClient = usePublicClient({ chainId: vault.chainId })

  const { data: receiver = null } = useQuery({
    queryKey: [
      'vault-unlock-receiver',
      vault.chainId,
      vault.address,
      address?.toLowerCase(),
    ],
    enabled: !!address && !!publicClient,
    queryFn: async (): Promise<Address | null> => {
      if (!address || !publicClient) return null

      return resolveUnlockReceiver({
        client: publicClient,
        vault: vault.address,
        owner: address,
      })
    },
  })

  return { receiver }
}
