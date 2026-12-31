import React, {
  ReactNode,
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from 'react'
import { useWaku } from '../waku/provider'
import { useContractCall, useEthers } from '@usedapp/core'
import { config } from '../../config'
import { useContracts } from '../../hooks/useContracts'
import {
  filterVerifiedFeaturesVotes,
  receiveWakuFeature,
  getAlreadyVotedList,
  AlreadyVoted,
} from '../../helpers/receiveWakuFeature'
import { FeaturedVoting } from '../../models/smartContract'
import { useTypedFeatureVote } from '../../hooks/useTypedFeatureVote'

type FeaturedVotesContext = {
  votes: any | null
  votesToSend: any | null
  alreadyVoted: AlreadyVoted
  activeVoting: FeaturedVoting | null
}

const FeaturedVotesContext = createContext<FeaturedVotesContext | null>(null)

const WAKU_REFRESH_INTERVAL_MS = 10_000

interface FeaturedVotesProviderProps {
  children: ReactNode
}

export function FeaturedVotesProvider({
  children,
}: FeaturedVotesProviderProps) {
  const { featuredVotingContract } = useContracts()
  const [votes, setVotes] = useState<any | null>(null)
  const [votesToSend, setVotesToSend] = useState<any | null>(null)
  const [alreadyVoted, setAlreadyVoted] = useState<AlreadyVoted>({})
  const [activeVoting, setActiveVoting] = useState<FeaturedVoting | null>(null)
  const { waku } = useWaku()
  const { chainId } = useEthers()
  const { getTypedFeatureVote } = useTypedFeatureVote()
  const alreadyVotedRef = useRef<AlreadyVoted>({})
  const getTypedFeatureVoteRef = useRef(getTypedFeatureVote)

  useEffect(() => {
    alreadyVotedRef.current = alreadyVoted
  }, [alreadyVoted])

  useEffect(() => {
    getTypedFeatureVoteRef.current = getTypedFeatureVote
  }, [getTypedFeatureVote])

  const [featuredVotings] =
    useContractCall({
      abi: featuredVotingContract.interface,
      address: featuredVotingContract.address,
      method: 'getVotings',
      args: [],
    }) ?? []

  useEffect(() => {
    if (featuredVotings) {
      const lastVoting: FeaturedVoting =
        featuredVotings[featuredVotings.length - 1]

      setActiveVoting(
        lastVoting && (!lastVoting.evaluated || !lastVoting.finalized)
          ? lastVoting
          : null,
      )
    }
  }, [featuredVotings])

  // getVotings is re-read every block, so key the round by its id rather than by object identity.
  const activeVotingKey = activeVoting?.id.toString() ?? null
  const activeVotingRef = useRef<FeaturedVoting | null>(activeVoting)

  useEffect(() => {
    activeVotingRef.current = activeVoting
  }, [activeVoting])

  // Another wallet can end the round; drop its voters so they do not block votes in the next round.
  useEffect(() => {
    alreadyVotedRef.current = {}
    setAlreadyVoted({})
    setVotesToSend(null)
    setVotes(null)
  }, [activeVotingKey])

  useEffect(() => {
    let isCancelled = false

    const loadFeatureVotes = async () => {
      const voting = activeVotingRef.current
      if (!chainId || !waku || !voting) {
        return
      }

      try {
        const { votes, votesToSend } = await receiveWakuFeature(
          waku,
          config.wakuConfig.wakuFeatureTopic,
          voting,
        )
        const verifiedVotes = await filterVerifiedFeaturesVotes(
          votesToSend,
          alreadyVotedRef.current,
          getTypedFeatureVoteRef.current,
        )
        const alreadyVotedList = await getAlreadyVotedList(votes)

        // A response that arrives after the round changed belongs to the old round.
        if (isCancelled) {
          return
        }

        setAlreadyVoted(alreadyVotedList)
        setVotesToSend(verifiedVotes)
        setVotes(votes)
      } catch (error) {
        console.error('Failed to load featured votes from Waku', {
          votingId: voting.id.toString(),
          error,
        })
      }
    }

    loadFeatureVotes()

    const task = setInterval(loadFeatureVotes, WAKU_REFRESH_INTERVAL_MS)
    return () => {
      isCancelled = true
      clearInterval(task)
    }
  }, [waku, chainId, activeVotingKey])

  return (
    <FeaturedVotesContext.Provider
      value={{ votes, votesToSend, alreadyVoted, activeVoting }}
    >
      {children}
    </FeaturedVotesContext.Provider>
  )
}

export function useFeaturedVotes() {
  const context = useContext(FeaturedVotesContext)

  if (!context) {
    throw new Error(
      'useFeaturedVotes must be used within a FeaturedVotesProvider',
    )
  }

  return context
}
