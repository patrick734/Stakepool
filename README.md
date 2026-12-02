# Stakepool ($STAKE)

A staking pool for every coin launched on Montra on **Elysium mainnet** (chain 99901). Anyone can fund a pool with
HYPE; holders stake the coin and earn that HYPE, streamed every second, in proportion to their stake. There's no lock
and no penalty.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Stakepool`, `StakeFeeVault`, tests (incl. a solvency fuzz test and a fork test on $ROOM), deploy and verify scripts |
| `web/` | Next.js site: every coin's pool (stake, unstake, claim, exit, fund), the list of pools, your stakes, creator fee claims, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Funding.** `fund(coin, duration)` (payable, 1 day to 365 days) adds the HYPE, minus the fee, to what hasn't
  streamed yet. The total is spread evenly until the later of the current end and now + duration, so funding can
  lengthen a stream but never cut one short.
- **Empty pools wait.** While nobody is staked, the stream's end moves out by the idle time, so no HYPE is lost.
- **Staking.** `stake`, `unstake`, `claim` and `exit` (unstake everything and claim) work any time. Fee-on-transfer
  coins are refused.
- **Fees.** Each funding pays `feeBps` (2% at launch, capped at 5%). `creatorShareBps` of it (50%) is credited to the
  coin's `creator()`, which anyone can claim on their behalf with `claimCreator(wallet)`, and the rest goes to the fee
  vault.
- **Reading.** `getPool`, `getPools(coins)`, `pendingOf`, `stakeOf`, `ratePerSecond`, `coinsCount`,
  `coinsPage(start, limit)` and `stakedCoinsOf`; events `Funded`, `Staked`, `Unstaked` and `RewardPaid`.
- **Owner:** can change only the fee and the creator's share. It can't touch stakes, streams or rewards.

## Tests

```bash
cd contracts && npm install && forge test        # 7 tests incl. a fuzz test: the contract always covers every staker's rewards
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract StakepoolFork -vv   # real $ROOM
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, $ROOM's real creator funded 1 HYPE over 7 days. Two stakers holding 75% and 25% earned 0.735 and 0.245
HYPE: exactly their shares, after the 2% fee.

The site was also tested end to end on a fork with $ROOM, using browser wallets:
- a 1 HYPE, 7-day funding waited untouched ("waiting for stakers") through 6 hours with no stakers;
- the fan staked 3M (75% of the pool), and a day later had earned 0.105003 HYPE (0.105 expected) and claimed it;
- a part unstake, a 5 HYPE 30-day funding that lengthened the stream to 0.191 HYPE/day, and an exit that returned all
  3M $ROOM;
- $ROOM's creator claimed its 0.06 HYPE share of fees;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`, `CREATOR_SHARE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <stakepool>`.
3. **Fill in `web/src/config/site.ts`** (`stakepool`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $STAKE**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $STAKE launches**: set `addresses.token`. Funding $STAKE's own pool, even with a little HYPE, gives visitors
   a live pool to try.
