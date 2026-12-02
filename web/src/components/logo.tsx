import { SITE } from "@/config/site";

/** The Stakepool mark: a stake (indigo) driven into a pool ring (emerald). Drawn on a 64 grid. */
export const STEM = "M32 6v34";
export const RING = "M8 46c0-5 10.7-9 24-9s24 4 24 9-10.7 9-24 9-24-4-24-9z";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(52,211,153,0.45))" } : undefined}>
      <path d={STEM} stroke="#818CF8" strokeWidth="6" strokeLinecap="round" />
      <path d={RING} stroke="#34D399" strokeWidth="6" />
    </svg>
  );
}

/** The brand name as a logo, in emerald. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
