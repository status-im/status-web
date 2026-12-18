import { expect } from 'chai'
import { BigNumber } from 'ethers'
import {
  createIsVoteRecorded,
  FeatureVoteArgs,
  selectUnrecordedVotes,
} from '../src/helpers/selectUnrecordedVotes'

const ALICE = '0x00000000000000000000000000000000000000a1'
const BOB = '0x00000000000000000000000000000000000000b0'
const COMMUNITY_A = '0x02aa'
const COMMUNITY_B = '0x02bb'
const COMMUNITY_C = '0x02cc'

function vote(voter: string, community: string): FeatureVoteArgs {
  return [
    voter,
    community,
    BigNumber.from(100),
    BigNumber.from(1),
    '0xr',
    '0xvs',
  ]
}

function recordedIn(pairs: [string, string][]) {
  const keys = pairs.map(([voter, community]) => `${voter}:${community}`)
  return async (voter: string, community: string) =>
    keys.includes(`${voter}:${community}`)
}

describe('selectUnrecordedVotes', () => {
  it('skips a later ballot another wallet recorded first and keeps the earlier ones', async () => {
    const votes = [
      vote(ALICE, COMMUNITY_A),
      vote(BOB, COMMUNITY_B),
      vote(ALICE, COMMUNITY_C),
    ]

    const batch = await selectUnrecordedVotes(
      votes,
      recordedIn([[ALICE, COMMUNITY_C]]),
      2,
    )

    expect(batch.map(([voter, community]) => [voter, community])).to.deep.eq([
      [ALICE, COMMUNITY_A],
      [BOB, COMMUNITY_B],
    ])
  })

  it('looks past a full batch of recorded ballots', async () => {
    const votes = [
      vote(ALICE, COMMUNITY_A),
      vote(BOB, COMMUNITY_A),
      vote(ALICE, COMMUNITY_B),
    ]

    const batch = await selectUnrecordedVotes(
      votes,
      recordedIn([
        [ALICE, COMMUNITY_A],
        [BOB, COMMUNITY_A],
      ]),
      2,
    )

    expect(batch.map(([voter, community]) => [voter, community])).to.deep.eq([
      [ALICE, COMMUNITY_B],
    ])
  })

  it('sends a repeated ballot once', async () => {
    const votes = [
      vote(ALICE, COMMUNITY_A),
      vote(ALICE.toUpperCase().replace('0X', '0x'), COMMUNITY_A),
    ]

    const batch = await selectUnrecordedVotes(votes, recordedIn([]), 2)

    expect(batch).to.have.length(1)
  })

  it('returns nothing when every ballot is recorded', async () => {
    const votes = [vote(ALICE, COMMUNITY_A)]

    const batch = await selectUnrecordedVotes(
      votes,
      recordedIn([[ALICE, COMMUNITY_A]]),
      2,
    )

    expect(batch).to.deep.eq([])
  })
})

describe('createIsVoteRecorded', () => {
  it('uses isVoteRecorded when the contract has it', async () => {
    let listReads = 0
    const isVoteRecorded = createIsVoteRecorded(
      async (voter, community) => voter === ALICE && community === COMMUNITY_A,
      async () => {
        listReads += 1
        return []
      },
    )

    expect(await isVoteRecorded(ALICE, COMMUNITY_A)).to.eq(true)
    expect(await isVoteRecorded(BOB, COMMUNITY_A)).to.eq(false)
    expect(listReads).to.eq(0)
  })

  it('falls back to the recorded votes once when isVoteRecorded reverts', async () => {
    let listReads = 0
    const isVoteRecorded = createIsVoteRecorded(
      async () => {
        throw new Error('execution reverted')
      },
      async () => {
        listReads += 1
        return [
          {
            voter: ALICE,
            community: COMMUNITY_A.toUpperCase().replace('0X', '0x'),
          },
        ]
      },
    )

    const votes = [
      vote(ALICE, COMMUNITY_A),
      vote(BOB, COMMUNITY_A),
      vote(ALICE, COMMUNITY_B),
    ]
    const batch = await selectUnrecordedVotes(votes, isVoteRecorded, 2)

    expect(batch.map(([voter, community]) => [voter, community])).to.deep.eq([
      [BOB, COMMUNITY_A],
      [ALICE, COMMUNITY_B],
    ])
    expect(listReads).to.eq(1)
  })
})
