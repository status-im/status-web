import { useCallback, useEffect, useState } from 'react'
import { useEthers } from '@usedapp/core'
import type { BigNumber } from 'ethers'
import { useContracts } from './useContracts'

type VotesCountState = {
  count: number | undefined
  hasError: boolean
}

const INITIAL_STATE: VotesCountState = { count: undefined, hasError: false }

/** Reads how many votes the contract stored for a featured voting, without loading the votes themselves. */
export function useFeaturedVotesCount(
  votingId: BigNumber | undefined,
  evaluatingPos: number | undefined,
) {
  const { library } = useEthers()
  const { featuredVotingContract } = useContracts()
  const [state, setState] = useState<VotesCountState>(INITIAL_STATE)
  const [attempt, setAttempt] = useState(0)
  const votingIdKey = votingId?.toString()

  useEffect(() => {
    if (!votingId || !library) {
      setState(INITIAL_STATE)
      return
    }

    let isCancelled = false
    setState(INITIAL_STATE)

    const contract = featuredVotingContract.connect(library)
    // Contracts deployed before getVotesCountByVotingId existed revert on it; count the stored votes instead.
    const readCount = (): Promise<number> =>
      contract
        .getVotesCountByVotingId(votingId)
        .then((count: BigNumber) => count.toNumber())
        .catch(() =>
          contract
            .getVotesByVotingId(votingId)
            .then((votes: unknown[]) => votes.length),
        )

    readCount()
      .then(count => {
        if (!isCancelled) {
          setState({ count, hasError: false })
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to read featured votes count', {
          votingId: votingIdKey,
          error,
        })
        if (!isCancelled) {
          setState({ count: undefined, hasError: true })
        }
      })

    return () => {
      isCancelled = true
    }
  }, [votingIdKey, evaluatingPos, library, featuredVotingContract, attempt])

  const retry = useCallback(() => setAttempt(current => current + 1), [])

  return { ...state, retry }
}
