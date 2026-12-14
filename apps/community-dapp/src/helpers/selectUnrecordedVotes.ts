import type { BigNumber } from 'ethers'

export type FeatureVoteArgs = [string, string, BigNumber, BigNumber, string, string]

export type IsVoteRecorded = (voter: string, community: string) => Promise<boolean>

function voteKey([voter, community]: FeatureVoteArgs): string {
  return `${voter.toLowerCase()}:${community.toLowerCase()}`
}

function dedupeVotes(votes: FeatureVoteArgs[]): FeatureVoteArgs[] {
  const keys = votes.map(voteKey)
  return votes.filter((vote, index) => keys.indexOf(voteKey(vote)) === index)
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

  for (let start = 0; start < candidates.length && batch.length < limit; start += limit) {
    const chunk = candidates.slice(start, start + limit)
    const recorded = await Promise.all(chunk.map(([voter, community]) => isVoteRecorded(voter, community)))
    batch = [...batch, ...chunk.filter((_, index) => !recorded[index])]
  }

  return batch.slice(0, limit)
}
