import { config } from '../config'
import { useFeaturedVotes } from '../providers/featuredVotes/provider'
import { useFeaturedVotesCount } from './useFeaturedVotesCount'

export const useFeaturedBatches = () => {
  const { activeVoting, votes } = useFeaturedVotes()
  const votesCountRead = useFeaturedVotesCount(activeVoting?.id, activeVoting?.evaluatingPos)
  const finalizationCount = {
    hasError: votesCountRead.hasError,
    retry: votesCountRead.retry,
  }

  if (!activeVoting) {
    return {
      verification: {
        batchCount: 1,
        batchDoneCount: 0,
        beingEvaluated: false,
      },
      finalization: null,
      finalizationCount,
    }
  }

  const evaluated = activeVoting.evaluated
  const finalized = activeVoting.finalized
  const allVotes = votes ?? {}
  const votesCount: number = Object.values(allVotes).reduce<number>(
    (acc: number, curr: any) => acc + Object.keys(curr?.votes).length,
    0,
  )

  const beingEvaluated = evaluated && !finalized
  const currentPosition = activeVoting.evaluatingPos
  const unverifiedVotesCount = votesCount - currentPosition + 1
  const verificationBatchCount = Math.ceil(votesCount / config.votesLimit)

  // The first finalization call recounts all stored votes, including the vote that started the round.
  const onChainVotesCount = votesCountRead.count ?? 0
  const remainingVotes = onChainVotesCount - (finalized ? currentPosition : 0)
  const finalizationBatchCount = Math.ceil(onChainVotesCount / config.votesLimit)

  return {
    verification: {
      batchCount: verificationBatchCount,
      batchDoneCount: verificationBatchCount - Math.ceil(unverifiedVotesCount / config.votesLimit),
      beingEvaluated,
    },
    finalization:
      remainingVotes > 0
        ? {
            limit: Math.min(remainingVotes, config.votesLimit),
            batchCount: finalizationBatchCount,
            batchDoneCount: finalizationBatchCount - Math.ceil(remainingVotes / config.votesLimit),
          }
        : null,
    finalizationCount,
  }
}
