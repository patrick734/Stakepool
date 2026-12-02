import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { MyStakes, PoolList } from "@/components/pool-boxes";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Staking pools on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Stake any coin. <span className="text-gold">Earn HYPE every second.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Every coin launched on Montra has a staking pool here. Anyone can fund it with HYPE, streamed to stakers over the time they choose; holders stake the coin and earn
            their share by the second. No lock, no penalty: unstake whenever you like.
          </p>
        </div>
        <Lookup />
        <PoolList index="02" />
        <MyStakes index="03" />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
