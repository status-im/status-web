import React, { useEffect, useState } from 'react'
import { InfoWrap, PageInfo } from '../PageInfo'
import { useContractFunction } from '@usedapp/core'
import { ConnectionNetwork } from '../ConnectionNetwork'
import { ProposeButton } from '../Button'
import { useFeaturedVotes } from '../../providers/featuredVotes/provider'
import { useFeaturedVotingState } from '../../hooks/useFeaturedVotingState'
import { useContracts } from '../../hooks/useContracts'
import { useFeaturedBatches } from '../../hooks/useFeaturedBatches'
import { useNextFeaturedBatch } from '../../hooks/useNextFeaturedBatch'
import { useAccount } from '../../hooks/useAccount'

export function DirectoryInfo() {
  const { isActive } = useAccount()
  const { featuredVotingContract } = useContracts()
  const loadNextFeaturedBatch = useNextFeaturedBatch()
  const { activeVoting } = useFeaturedVotes()
  const featuredVotingState = useFeaturedVotingState(activeVoting)
  const castVotes = useContractFunction(featuredVotingContract, 'castVotes')
  const finalizeVoting = useContractFunction(featuredVotingContract, 'finalizeVoting')
  const [loading, setLoading] = useState(false)
  const { verification, finalization, finalizationCount } = useFeaturedBatches()

  useEffect(() => {
    if (finalizeVoting.state.status === 'Success' || castVotes.state.status === 'Success') {
      history.go(0)
    }
  }, [finalizeVoting.state.status, castVotes.state.status])

  if (!activeVoting) {
    return (
      <InfoWrap>
        <PageInfo
          heading="Current directory"
          text="Vote on your favourite communities being included in
      Weekly Featured Communities"
        />

        <ConnectionNetwork />
      </InfoWrap>
    )
  }

  return (
    <InfoWrap>
      <PageInfo
        heading="Current directory"
        text="Vote on your favourite communities being included in
      Weekly Featured Communities"
      />

      <ConnectionNetwork />
      {isActive && featuredVotingState === 'verification' && (
        <ProposeButton
          onClick={async () => {
            setLoading(true)
            try {
              const batchedVotes = await loadNextFeaturedBatch()
              if (batchedVotes.length > 0) {
                await castVotes.send(batchedVotes)
              }
            } catch (error) {
              console.error('Failed to verify featured votes', error)
            } finally {
              setLoading(false)
            }
          }}
        >
          {loading ? (
            'Waiting...'
          ) : (
            <>
              Verify Weekly featured{' '}
              {verification.batchCount > 1 && (
                <>
                  ({verification.beingEvaluated ? verification.batchDoneCount : 0}/{verification.batchCount} verified)
                </>
              )}
            </>
          )}
        </ProposeButton>
      )}
      {isActive && featuredVotingState === 'ended' && finalization && (
        <ProposeButton onClick={() => finalizeVoting.send(finalization.limit)}>
          Finalize Weekly featured{' '}
          {finalization.batchCount > 1 && (
            <>
              ({finalization.batchDoneCount}/{finalization.batchCount} finalized)
            </>
          )}
        </ProposeButton>
      )}
      {isActive && featuredVotingState === 'ended' && finalizationCount.hasError && (
        <ProposeButton onClick={finalizationCount.retry}>Could not load votes. Retry</ProposeButton>
      )}
    </InfoWrap>
  )
}
