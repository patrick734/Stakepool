"use client";

import type { Address } from "viem";
import { useAccount } from "wagmi";
import { useCoin, useNames } from "@/lib/coins";
import { explorerAddress } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { span, streamOf, usePools } from "@/lib/pools";
import { ClaimBox } from "./claim-box";
import { CoinArt } from "./coin-art";
import { FundBox, StakeBox } from "./pool-boxes";
import { Stat } from "./ui";

/** A coin's page: its staking pool (stake, claim, fund) and the creator's fee share. */
export function CoinView({ coin }: { coin: Address }) {
  const { address } = useAccount();
  const now = useNow();
  const c = useCoin(coin);
  const { pools } = usePools([coin]);
  const p = pools[0];
  const s = p ? streamOf(p, now) : undefined;
  const creatorName = useNames(c.creator ? [c.creator] : [])(c.creator ?? "");
  const mine = !!address && !!c.creator && address.toLowerCase() === c.creator.toLowerCase();
  const dec = c.decimals ?? 18;
  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <CoinArt src={c.image} symbol={c.symbol} size={72} />
          <div className="min-w-0 flex-1">
            <span className="label">Staking pool</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">
              {c.name ?? "…"} <span className="text-gold">{c.symbol ? `$${c.symbol}` : ""}</span>
            </h1>
            {c.description && <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-soft">{c.description}</p>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Staked" accent="gold" value={fmt(p?.totalStaked ?? 0n, dec)} sub={`${p?.stakers ?? 0} staker${p?.stakers === 1 ? "" : "s"}`} />
          <Stat
            label="Rewards"
            value={s?.state === "running" ? fmt(s.perDay, 18, 5) : "0"}
            sub={
              s?.state === "running"
                ? `HYPE/day · ${span(s.left)} left`
                : s?.state === "paused"
                  ? `waiting for stakers (${span(s.left)} of rewards)`
                  : "HYPE/day · fund it to start"
            }
          />
          <Stat label="Funded" value={fmt(p?.funded ?? 0n)} sub={`HYPE in all · ${fmt(p?.paid ?? 0n)} claimed`} />
          <Stat
            label="Creator"
            accent="sea"
            value={c.creator ? (creatorName ?? short(c.creator)) : c.loading ? "…" : "none"}
            sub={
              c.creator ? (
                <a href={explorerAddress(c.creator)} target="_blank" rel="noreferrer" className="hover:text-sea">
                  earns half of funding fees ↗
                </a>
              ) : (
                "this coin names no creator"
              )
            }
          />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <StakeBox coin={coin} pool={p} symbol={c.symbol} decimals={dec} />
          </div>
          <div className="panel p-4 sm:p-5">
            <span className="label">How it works</span>
            <ul className="mt-3 space-y-2 text-[13.5px] leading-relaxed text-soft">
              <li>Rewards stream every second to everyone staked, in proportion to their stake. Stake later and you earn from then on.</li>
              <li>Funding adds to the stream until the later of its current end and the time the funder picks, so it never ends a stream early.</li>
              <li>If nobody is staked, the stream waits: rewards aren&apos;t lost, they start again when someone stakes.</li>
            </ul>
          </div>
        </div>
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <FundBox coin={coin} pool={p} symbol={c.symbol} />
          </div>
          {c.creator && (
            <div className="panel p-4 sm:p-5">
              <span className="label">{mine ? "Your half of funding fees" : "The creator's share of funding fees"}</span>
              <div className="mt-3">
                <ClaimBox creator={c.creator} mine={mine} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
