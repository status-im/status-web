import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient } from 'wagmi'

import { isGUSDVault, type Vault } from '~constants/address'
import { resolveUnlockReceiver } from '~utils/unlock-receiver'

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
    // The GUSD vault's address is its depositor, which keeps no unlock time
    enabled: !!address && !!publicClient && !isGUSDVault(vault),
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
