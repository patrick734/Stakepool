"use client";

import type { Address } from "viem";
import { useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { stakepool } from "./coins";

export type Pool = {
  coin: Address;
  totalStaked: bigint;
  stakers: number;
  periodFinish: number;
  lastUpdate: number;
  rewardRate: bigint;
  funded: bigint;
  paid: bigint;
};

const toPool = (coin: Address, x: unknown): Pool => {
  const p = x as Record<string, unknown>;
  return {
    coin,
    totalStaked: p.totalStaked as bigint,
    stakers: Number(p.stakers),
    periodFinish: Number(p.periodFinish),
    lastUpdate: Number(p.lastUpdate),
    rewardRate: p.rewardRate as bigint,
    funded: p.funded as bigint,
    paid: p.paid as bigint,
  };
};

/** Pools for a list of coins. */
export function usePools(coins: readonly Address[]) {
  const q = useReadContract({ ...stakepool, functionName: "getPools", args: [coins as Address[]], query: { enabled: IS_LIVE && coins.length > 0, refetchInterval: 12_000 } });
  return { pools: ((q.data as unknown[] | undefined) ?? []).map((x, i) => toPool(coins[i], x)), refetch: q.refetch, isLoading: q.isLoading && coins.length > 0 };
}

/** The newest `n` pools, newest first. */
export function useNewestPools(n: number) {
  const count = useReadContract({ ...stakepool, functionName: "coinsCount", query: { enabled: IS_LIVE, refetchInterval: 12_000 } }).data as bigint | undefined;
  const c = Number(count ?? 0n);
  const page = useReadContract({
    ...stakepool,
    functionName: "coinsPage",
    args: [BigInt(Math.max(0, c - n)), BigInt(n)],
    query: { enabled: IS_LIVE && c > 0, refetchInterval: 12_000 },
  }).data as readonly Address[] | undefined;
  return { ...usePools([...(page ?? [])].reverse()), total: c };
}

/** The stream's state: running (with HYPE/day), paused (funded, nobody staked) or ended. */
export function streamOf(p: Pool, now: number) {
  const left = p.periodFinish > now ? p.periodFinish - now : 0;
  if (!left) return { state: "ended" as const, perDay: 0n, left: 0 };
  // While nobody is staked the stream waits: its end keeps moving out.
  if (p.totalStaked === 0n) return { state: "paused" as const, perDay: (p.rewardRate * 86_400n) / 10n ** 18n, left: p.periodFinish - p.lastUpdate };
  return { state: "running" as const, perDay: (p.rewardRate * 86_400n) / 10n ** 18n, left };
}

/** "3d 4h", "5h 10m", "12m". */
export function span(seconds: number) {
  const s = Math.max(0, seconds);
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.ceil(s / 60)}m`;
}
