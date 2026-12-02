"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Stakepool", a.stakepool],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Staked tokens stay in the Stakepool contract until their owner unstakes them, any time, in full or in part, with no lock and no penalty. Nobody else can move them.",
    "Rewards stream every second to stakers in proportion to their stake. The contract always holds the HYPE for every staker's earnings, and anyone can see each pool's stream.",
    "Funding is added to the stream until the later of its current end and the funder's chosen time, so nobody can cut a stream short. While a pool is empty, its stream waits.",
    "Each funding pays a fee (2% at launch, never more than 5%): half to the coin's creator, the rest to the fee vault. Staking, unstaking and claiming are free.",
    "The team can change only the fee and that split. It can't touch stakes, streams or rewards.",
  ];
  return (
    <Section id="contracts" index="05" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
