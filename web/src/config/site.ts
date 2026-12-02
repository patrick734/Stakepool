/**
 * Every setting for the Stakepool site lives here. Until Stakepool's address is set, the site shows its pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Stakepool",
    ticker: "STAKE",
    tagline: "A staking pool for every Montra coin on Elysium. Anyone funds it with HYPE; holders stake the coin and earn that HYPE every second, unstake any time.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    stakepool: "0xE7c61ea5919b7E44C6C650Cb1209fC364717a80b" as `0x${string}` | "",
    feeVault: "0x571e328967AAA9529fE657EE081172Cb82512D50" as `0x${string}` | "",
    /** The $STAKE token, once launched on Montra. */
    token: "0x364e0fccef26d949c863b3eef50a58eddc6a1330" as `0x${string}` | "",
  },
  /** Block Stakepool was deployed at. */
  deployBlock: 15618542,

  /** ElyNames on Elysium, for showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  /** Quick picks for funding a pool, in HYPE. */
  fundAmounts: ["0.5", "1", "5", "10"],
  /** Quick picks for how long funding streams, in days. */
  fundDays: [7, 30, 90],
  /** How many of the newest pools the home page lists. */
  poolsShown: 60,

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://stakepool.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once Stakepool's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.stakepool);
