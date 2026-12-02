import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Stakepool does",
      body: (
        <p>
          Stakepool gives every coin launched on Montra on Elysium (chain {ELYSIUM.id}) a staking pool. Anyone can fund a pool with HYPE; holders stake the coin and earn that HYPE,
          streamed every second, in proportion to their stake.
        </p>
      ),
    },
    {
      id: "stake",
      title: "Staking",
      body: (
        <Bullets
          items={[
            <>Open a coin, approve and stake any amount. You earn from that moment, by the second, as your share of the pool.</>,
            <>Claim whenever you like. Unstake any time, in part or in full; there is no lock and no penalty. Exit does both at once.</>,
          ]}
        />
      ),
    },
    {
      id: "fund",
      title: "Funding",
      body: (
        <Bullets
          items={[
            <>Send HYPE and pick a time (7, 30 or 90 days on the site; 1 day to a year in the contract). It is added to what hasn&apos;t streamed yet.</>,
            <>The stream then runs until the later of its current end and now plus your time, evenly. Funding can lengthen a stream but never cut one short.</>,
            <>If nobody is staked, the stream waits and starts again with the next staker, so no HYPE is lost.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          Each funding pays a 2% fee (capped at 5%). Half goes to the coin&apos;s creator, who can claim it any time; the rest goes to the fee vault, which sends it only to the
          treasury. Staking and claiming are free. ${t} is Stakepool&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Stakepool", SITE.addresses.stakepool],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">fund(coin, duration)</span> (payable), <span className="num">stake(coin, amount)</span>, <span className="num">unstake</span>,{" "}
          <span className="num">claim(coin)</span>, <span className="num">exit(coin)</span>, <span className="num">claimCreator(wallet)</span>. Reads:{" "}
          <span className="num">getPool</span>, <span className="num">getPools</span>, <span className="num">pendingOf</span>, <span className="num">stakeOf</span>,{" "}
          <span className="num">ratePerSecond</span>, <span className="num">coinsPage</span>, <span className="num">stakedCoinsOf</span>. Events:{" "}
          <span className="num">Funded</span>, <span className="num">Staked</span>, <span className="num">Unstaked</span>, <span className="num">RewardPaid</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>A HYPE-funded staking pool for every Montra coin. Stake, earn by the second, unstake any time.</p>}
      sections={sections}
    />
  );
}
