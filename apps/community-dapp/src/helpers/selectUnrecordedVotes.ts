import type { BigNumber } from 'ethers'

export type FeatureVoteArgs = [
  string,
  string,
  BigNumber,
  BigNumber,
  string,
  string,
]

export type IsVoteRecorded = (
  voter: string,
  community: string,
) => Promise<boolean>

export type RecordedVote = { voter: string; community: string }

export function voteKey(voter: string, community: string): string {
  return `${voter.toLowerCase()}:${community.toLowerCase()}`
}

function dedupeVotes(votes: FeatureVoteArgs[]): FeatureVoteArgs[] {
  const keys = votes.map(([voter, community]) => voteKey(voter, community))
  return votes.filter((_, index) => keys.indexOf(keys[index]) === index)
}

/**
 * Checks recorded ballots with the contract's `isVoteRecorded`. Contracts deployed before that view existed revert,
 * so on failure this loads the recorded votes once and answers from them instead.
 */
export function createIsVoteRecorded(
  readIsVoteRecorded: IsVoteRecorded,
  readRecordedVotes: () => Promise<RecordedVote[]>,
): IsVoteRecorded {
  let recordedKeys: Promise<Set<string>> | null = null

  const loadRecordedKeys = () => {
    if (!recordedKeys) {
      recordedKeys = readRecordedVotes().then(
        votes =>
          new Set(votes.map(vote => voteKey(vote.voter, vote.community))),
      )
    }
    return recordedKeys
  }

  return async (voter, community) => {
    if (!recordedKeys) {
      try {
        return await readIsVoteRecorded(voter, community)
      } catch (error) {
        console.warn(
          'isVoteRecorded is unavailable, reading recorded votes instead',
          error,
        )
      }
    }
    const keys = await loadRecordedKeys()
    return keys.has(voteKey(voter, community))
  }
}

/**
 * Picks the next `limit` ballots the contract has not recorded yet, in list order.
 * Ballots can land on chain out of order, so a position in the list says nothing about what is recorded.
 */
export async function selectUnrecordedVotes(
  votes: FeatureVoteArgs[],
  isVoteRecorded: IsVoteRecorded,
  limit: number,
): Promise<FeatureVoteArgs[]> {
  const candidates = dedupeVotes(votes)
  let batch: FeatureVoteArgs[] = []

  for (
    let start = 0;
    start < candidates.length && batch.length < limit;
    start += limit
  ) {
    const chunk = candidates.slice(start, start + limit)
    const recorded = await Promise.all(
      chunk.map(([voter, community]) => isVoteRecorded(voter, community)),
    )
    batch = [...batch, ...chunk.filter((_, index) => !recorded[index])]
  }

  return batch.slice(0, limit)
}
