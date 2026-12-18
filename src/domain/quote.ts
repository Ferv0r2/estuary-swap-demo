import type { AssetId, Chain } from './assets';

export const PROVIDER_IDS = [
  'kestrel',
  'halcyon',
  'orrery',
  'bramble',
  'quillon',
  'lanternfish',
  'tessel',
  'mosswell',
  'pellucid',
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface QuoteRequest {
  from: AssetId;
  to: AssetId;
  /** Smallest units of `from`. */
  amountIn: bigint;
}

export interface FeeLine {
  asset: AssetId;
  amount: bigint;
}

/**
 * The one shape every adapter returns, whatever the provider's API looks like.
 * All amounts are bigint in the asset's smallest unit.
 */
export interface Quote {
  provider: ProviderId;
  quoteId: string;
  from: AssetId;
  to: AssetId;
  /** [from, to] for a direct market, [from, hub, to] for a two-hop route. */
  route: readonly AssetId[];
  /** Exactly what the user sends. */
  amountIn: bigint;
  /** Net amount received after every provider fee. Quotes rank on this. */
  amountOut: bigint;
  /** Provider fees, already deducted from amountOut. Informational. */
  fees: readonly FeeLine[];
  rateType: 'fixed' | 'floating';
  /** Accepted input range, in `from` units. */
  limits: { min: bigint; max: bigint };
  /** Epoch ms after which the quote must not be executed. */
  expiresAt: number;
  etaSeconds: number;
  /**
   * How funds reach the provider. `deposit` sends to a provider address;
   * `router` calls a contract, which for ERC-20 needs an allowance for `spender`.
   */
  settlement: { kind: 'deposit' } | { kind: 'router'; spender: string };
}

/** The normalized answer to "create this trade". Checked before anything is sent. */
export interface Trade {
  provider: ProviderId;
  tradeId: string;
  /** Network the provider says the deposit address lives on, as reported, lowercased. */
  depositNetwork: string;
  depositAddress: string;
  depositMemo: string | null;
  /** What the provider expects to receive, in `from` units. */
  depositAmount: bigint;
  /** Provider's accepted range at trade time, in `from` units. */
  limits: { min: bigint; max: bigint };
}

export type ProviderNetworkName = string;

/** Maps the network names providers use onto our chains. Unknown names stay unknown. */
export function chainFromNetworkName(name: ProviderNetworkName): Chain | null {
  const key = name.trim().toLowerCase();
  const table: Record<string, Chain> = {
    btc: 'bitcoin',
    bitcoin: 'bitcoin',
    eth: 'ethereum',
    ethereum: 'ethereum',
    erc20: 'ethereum',
    'eth-mainnet': 'ethereum',
    sol: 'solana',
    solana: 'solana',
    xrp: 'xrpl',
    xrpl: 'xrpl',
    ripple: 'xrpl',
    atom: 'cosmos',
    cosmos: 'cosmos',
    'cosmoshub-4': 'cosmos',
  };
  return table[key] ?? null;
}
