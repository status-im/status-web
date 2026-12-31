# Protocol properties and invariants

The properties these contracts have to uphold, and the format for recording them. Covers [`contracts/`](../contracts) and the Foundry suite in [`test/`](../test).

`Property` states one thing that must stay true. `Type` is one of Valid State, State Transition, Variable Transition, High-Level Property or Unit Test. `Risk` is High, Medium or Low. `Tested` says whether a (fuzz) test covers the property today.

The table is short: most properties have not been written down here yet. The suite in [`test/`](../test), 59 tests over the three contracts, is what pins the behaviour down for now. A property earns a row once it is stated as something a test can check, and the row should point at that test once one exists.

| Property                                                                                                                                                                                                                     | Type                | Risk | Tested                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| A featured round accepts at most `MAX_CANDIDATES_PER_VOTING` communities, each key at most `MAX_COMMUNITY_KEY_LENGTH` bytes, so the first and last `finalizeVoting(1)` calls stay under the EIP-7825 per-transaction gas cap | High-Level Property | High | Yes, `CandidateLimitsTest` in [`test/FeaturedVotingContract.t.sol`](../test/FeaturedVotingContract.t.sol) |
