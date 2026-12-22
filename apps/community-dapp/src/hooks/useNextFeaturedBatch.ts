import { useCallback } from 'react'
import { useEthers } from '@usedapp/core'
import { config } from '../config'
import {
  mapFeaturesVotes,
  receiveWakuFeature,
} from '../helpers/receiveWakuFeature'
import {
  createIsVoteRecorded,
  RecordedVote,
  selectUnrecordedVotes,
} from '../helpers/selectUnrecordedVotes'
import { useFeaturedVotes } from '../providers/featuredVotes/provider'
import { useWaku } from '../providers/waku/provider'
import { useContracts } from './useContracts'
import { useTypedFeatureVote } from './useTypedFeatureVote'

/** Returns a loader for the next batch of Waku ballots the featured voting contract has not recorded yet. */
export function useNextFeaturedBatch() {
  const { library } = useEthers()
  const { waku } = useWaku()
  const { activeVoting } = useFeaturedVotes()
  const { featuredVotingContract } = useContracts()
  const { getTypedFeatureVote } = useTypedFeatureVote()

  return useCallback(async () => {
    if (!activeVoting || !library) {
      return []
    }

    const { votesToSend } = await receiveWakuFeature(
      waku,
      config.wakuConfig.wakuFeatureTopic,
      activeVoting,
    )
    const votes = mapFeaturesVotes(votesToSend, getTypedFeatureVote)
    const contract = featuredVotingContract.connect(library)

    const isVoteRecorded = createIsVoteRecorded(
      (voter, community) =>
        contract.isVoteRecorded(activeVoting.id, community, voter),
      async (): Promise<RecordedVote[]> =>
        contract.getVotesByVotingId(activeVoting.id),
    )

    return selectUnrecordedVotes(votes, isVoteRecorded, config.votesLimit)
  }, [activeVoting, library, waku, featuredVotingContract, getTypedFeatureVote])
}
