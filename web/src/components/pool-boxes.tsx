"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { formatUnits, parseEther, parseUnits, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useReadContracts, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { stakepool, useNames, useTickers } from "@/lib/coins";
import { explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { confirmed, explain, useNow, useReadyWallet } from "@/lib/hooks";
import { span, streamOf, useNewestPools, usePools, type Pool } from "@/lib/pools";
import { ClaimBox } from "./claim-box";
import { Section } from "./ui";

type Msg = { text: string; tx?: string } | null;
const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;

function useSend() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const run = async (steps: (w: typeof writeContractAsync, wait: (h: `0x${string}`) => Promise<unknown>, step: (s: string) => void) => Promise<`0x${string}`>, done: string) => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Confirm in your wallet…");
      const hash = await steps(writeContractAsync, (h) => confirmed(pc!, h), setBusy);
      setBusy("Confirming…");
      await confirmed(pc!, hash);
      setMsg({ text: done, tx: hash });
      await qc.invalidateQueries();
      return true;
    } catch (e) {
      setMsg({ text: explain(e) });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, msg, run, pc };
}

function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p className="num text-[12px] text-soft">
      {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
}

const parse = (v: string, decimals: number) => {
  try {
    return v ? parseUnits(v, decimals) : 0n;
  } catch {
    return 0n;
  }
};

/** Stake, unstake, claim and exit a coin's pool, with your share and earnings. */
export function StakeBox({ coin, pool, symbol, decimals = 18 }: { coin: Address; pool?: Pool; symbol?: string; decimals?: number }) {
  const { address } = useAccount();
  const now = useNow();
  const [v, setV] = useState("");
  const { busy, msg, run, pc } = useSend();
  const q = { enabled: IS_LIVE && !!address, refetchInterval: 8_000 };
  const staked = (useReadContract({ ...stakepool, functionName: "stakeOf", args: [coin, address!], query: q }).data as bigint | undefined) ?? 0n;
  const pending = (useReadContract({ ...stakepool, functionName: "pendingOf", args: [coin, address!], query: q }).data as bigint | undefined) ?? 0n;
  const held = useReadContract({ address: coin, abi: erc20Abi, functionName: "balanceOf", args: [address!], chainId: ELYSIUM.id, query: q }).data as bigint | undefined;
  const amount = parse(v, decimals);
  const sym = symbol ? `$${symbol}` : "tokens";
  const total = pool?.totalStaked ?? 0n;
  const s = pool ? streamOf(pool, now) : undefined;
  const share = total > 0n ? Number((staked * 10_000n) / total) / 100 : 0;
  const myDay = s && total > 0n && s.state === "running" ? (s.perDay * staked) / total : 0n;
  return (
    <div className="space-y-2.5">
      <span className="label">Stake {sym}</span>
      <div className="num grid grid-cols-2 gap-2 text-[12.5px]">
        <div className="border border-line bg-panel-2 px-3 py-2">
          <div className="text-muted">Your stake</div>
          <div className="text-[15px] text-text">{fmt(staked, decimals)}</div>
          <div className="text-[11px] text-dim">{staked > 0n ? `${share}% of the pool · ${fmt(myDay, 18, 5)} HYPE/day` : "nothing staked"}</div>
        </div>
        <div className="border border-line bg-panel-2 px-3 py-2">
          <div className="text-muted">Earned</div>
          <div className="text-[15px] text-gold">{fmt(pending, 18, 6)} HYPE</div>
          <div className="text-[11px] text-dim">grows every second</div>
        </div>
      </div>
      <div className="flex gap-2">
        <input
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="stake amount"
          placeholder={held != null ? `you hold ${fmt(held, decimals)}` : "amount"}
          className="num h-10 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[14px] outline-none focus:border-gold/60"
        />
        <button onClick={() => setV(held != null ? formatUnits(held, decimals) : "")} className="btn h-10 px-3 text-[10.5px]">
          All
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          onClick={() =>
            void run(
              async (w, wait, step) => {
                const allowed = (await pc!.readContract({ address: coin, abi: erc20Abi, functionName: "allowance", args: [address!, stakepool.address] })) as bigint;
                if (allowed < amount) {
                  step(`Approve ${sym} in your wallet…`);
                  await wait(await w({ address: coin, abi: erc20Abi, functionName: "approve", args: [stakepool.address, amount], chainId: ELYSIUM.id }));
                  step("Stake: confirm in your wallet…");
                }
                return w({ ...stakepool, functionName: "stake", args: [coin, amount] });
              },
              `Staked ${fmt(amount, decimals)} ${sym}.`,
            ).then((ok) => ok && setV(""))
          }
          disabled={!IS_LIVE || !!busy || amount === 0n || (held != null && amount > held)}
          className="btn btn-gold h-10"
        >
          {busy ?? "Stake"}
        </button>
        <button
          onClick={() =>
            void run((w) => w({ ...stakepool, functionName: "unstake", args: [coin, amount] }), `Unstaked ${fmt(amount, decimals)} ${sym}.`).then((ok) => ok && setV(""))
          }
          disabled={!IS_LIVE || !!busy || amount === 0n || amount > staked}
          className="btn h-10"
        >
          Unstake
        </button>
        <button
          onClick={() => void run((w) => w({ ...stakepool, functionName: "claim", args: [coin] }), `Claimed ${fmt(pending, 18, 6)} HYPE.`)}
          disabled={!IS_LIVE || !!busy || pending === 0n}
          className="btn btn-sea h-10 !bg-sea/15"
        >
          Claim HYPE
        </button>
        <button
          onClick={() => void run((w) => w({ ...stakepool, functionName: "exit", args: [coin] }), "Unstaked everything and claimed your HYPE.")}
          disabled={!IS_LIVE || !!busy || (staked === 0n && pending === 0n)}
          className="btn h-10"
        >
          Exit all
        </button>
      </div>
      <Note msg={msg} />
      <p className="text-[11px] leading-relaxed text-dim">No lock and no penalty: unstake any time. Coins that take a fee on transfer can&apos;t be staked.</p>
    </div>
  );
}

/** Fund a coin's pool with HYPE, streamed to its stakers over a chosen time. */
export function FundBox({ coin, pool, symbol }: { coin: Address; pool?: Pool; symbol?: string }) {
  const { address } = useAccount();
  const now = useNow();
  const [v, setV] = useState<string>(SITE.fundAmounts[1]);
  const [d, setD] = useState<number>(SITE.fundDays[1]);
  const { busy, msg, run } = useSend();
  const feeBps = (useReadContract({ ...stakepool, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0;
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address, refetchInterval: 10_000 } }).data?.value;
  let value = 0n;
  try {
    value = v ? parseEther(v) : 0n;
  } catch {
    value = 0n;
  }
  const added = value - (value * BigInt(feeBps)) / 10_000n;
  // What the stream looks like afterwards: the unstreamed rest plus this, until the later of the current end and now + d.
  const s = pool ? streamOf(pool, now) : undefined;
  const leftSec = s?.left ?? 0;
  const leftHype = pool && leftSec > 0 ? (pool.rewardRate * BigInt(leftSec)) / 10n ** 18n : 0n;
  const until = Math.max(leftSec, d * 86_400);
  const perDay = until > 0 ? ((leftHype + added) * 86_400n) / BigInt(until) : 0n;
  const sym = symbol ? `$${symbol}` : "this coin's";
  return (
    <div className="space-y-2.5">
      <span className="label">Fund the pool</span>
      <p className="text-[12.5px] leading-relaxed text-soft">Send HYPE to {sym} stakers, streamed evenly over the time you pick. Teams, holders and fans can all fund it.</p>
      <div className="flex gap-2">
        <input
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="fund amount"
          className="num h-10 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[14px] outline-none focus:border-gold/60"
        />
        <span className="num flex items-center text-[12px] text-muted">HYPE</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SITE.fundAmounts.map((a) => (
          <button key={a} onClick={() => setV(a)} className={chip(v === a)}>
            {a}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label">Over</span>
        {SITE.fundDays.map((x) => (
          <button key={x} onClick={() => setD(x)} className={chip(d === x)}>
            {x} days
          </button>
        ))}
      </div>
      <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12.5px] leading-relaxed">
        <div className="flex justify-between">
          <span className="text-muted">Goes to stakers</span>
          <b className="text-gold">{fmt(added)} HYPE</b>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">Stream afterwards</span>
          <span className="text-soft">
            {fmt(perDay, 18, 5)} HYPE/day for {span(until)}
          </span>
        </div>
        <div className="mt-1 text-[11px] text-dim">
          {feeBps / 100}% fee, half of it to the coin&apos;s creator.{leftSec > d * 86_400 ? " The current stream runs longer, so this is spread to its end." : ""}
        </div>
      </div>
      {hype != null && value > hype && <p className="num text-[11.5px] text-amber">More than you hold.</p>}
      <button
        onClick={() => void run((w) => w({ ...stakepool, functionName: "fund", args: [coin, BigInt(d * 86_400)], value }), `Funded ${fmt(added)} HYPE to stakers.`)}
        disabled={!IS_LIVE || !!busy || value === 0n || (hype != null && value > hype)}
        className="btn btn-gold h-11 w-full"
      >
        {busy ?? (!IS_LIVE ? "Opens at launch" : `Fund ${v || "0"} HYPE`)}
      </button>
      <Note msg={msg} />
    </div>
  );
}

function PoolRows({ pools, mine }: { pools: readonly Pool[]; mine?: (i: number) => { staked?: bigint; pending?: bigint } }) {
  const now = useNow();
  const tickers = useTickers(pools.map((p) => p.coin));
  return (
    <div className="divide-y divide-line border-y border-line">
      {pools.map((p, i) => {
        const s = streamOf(p, now);
        const me = mine?.(i);
        return (
          <Link
            key={p.coin}
            href={`/coin/${p.coin}`}
            data-pool={p.coin}
            className="num grid gap-2 py-3 text-[12.5px] hover:bg-panel-2 sm:grid-cols-[1fr_1.2fr_1.2fr_1fr] sm:items-center sm:px-2"
          >
            <div className="font-semibold text-gold">{tickers(p.coin) ?? short(p.coin)} pool</div>
            <div className="text-soft">
              {fmt(p.totalStaked)} staked
              <div className="text-[11.5px] text-muted">
                {p.stakers} staker{p.stakers === 1 ? "" : "s"}
              </div>
            </div>
            <div className="text-soft">
              {s.state === "running" ? `${fmt(s.perDay, 18, 5)} HYPE/day` : s.state === "paused" ? "waiting for stakers" : "no rewards now"}
              <div className="text-[11.5px] text-muted">
                {s.state === "running" ? `${span(s.left)} left` : s.state === "paused" ? `${span(s.left)} of rewards waiting` : `${fmt(p.funded)} HYPE funded in all`}
              </div>
            </div>
            <div className="text-soft sm:text-right">
              {me ? (
                <>
                  {fmt(me.staked ?? 0n)} staked
                  <div className="text-[11.5px] text-gold">{me.pending != null ? `${fmt(me.pending, 18, 6)} HYPE earned` : ""}</div>
                </>
              ) : (
                <>
                  {fmt(p.paid)} HYPE paid
                  <div className="text-[11.5px] text-muted">open →</div>
                </>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

/** The newest pools. */
export function PoolList({ index }: { index: string }) {
  const { pools, isLoading, total } = useNewestPools(SITE.poolsShown);
  return (
    <Section id="pools" index={index} title="Pools" right={<span className="num text-[11.5px] text-muted">{total} in all</span>}>
      {pools.length ? (
        <PoolRows pools={pools} />
      ) : (
        <p className="text-[13px] text-muted">
          {!IS_LIVE ? "Pools appear here once Stakepool is live." : isLoading ? "Loading…" : "No pools yet. Open a coin to fund or stake the first one."}
        </p>
      )}
    </Section>
  );
}

/** The connected wallet's stakes and earnings, and its creator fee share. */
export function MyStakes({ index }: { index: string }) {
  const { address } = useAccount();
  const coins =
    (useReadContract({ ...stakepool, functionName: "stakedCoinsOf", args: [address!], query: { enabled: IS_LIVE && !!address, refetchInterval: 12_000 } }).data as
      | readonly Address[]
      | undefined) ?? [];
  const list = [...coins].reverse();
  const { pools } = usePools(list);
  const r = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((c) => [
      { ...stakepool, functionName: "stakeOf" as const, args: [c, address!] },
      { ...stakepool, functionName: "pendingOf" as const, args: [c, address!] },
    ]),
    query: { enabled: IS_LIVE && !!address && list.length > 0, refetchInterval: 10_000 },
  });
  const mine = (i: number) => ({ staked: r.data?.[2 * i]?.result as bigint | undefined, pending: r.data?.[2 * i + 1]?.result as bigint | undefined });
  const names = useNames(address ? [address] : []);
  return (
    <Section id="mine" index={index} title="My stakes" right={address ? <span className="num text-[11.5px] text-muted">{names(address) ?? short(address)}</span> : undefined}>
      {!address ? (
        <p className="text-[13px] text-muted">Connect your wallet to see your stakes.</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          {pools.length ? <PoolRows pools={pools} mine={mine} /> : <p className="text-[13px] text-muted">You haven&apos;t staked anything yet. Open a coin to stake it.</p>}
          <div>
            <span className="label">If you launched a coin: your half of funding fees on its pool</span>
            <div className="mt-3">
              <ClaimBox creator={address} mine />
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
