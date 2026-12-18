import { ASSETS, type AssetId } from '../domain/assets';
import type { SwapPlan, WalletSnapshot } from '../domain/confirm';
import type { Quote } from '../domain/quote';
import { bps, parseUnits } from '../domain/units';
import { mockAddress, mockTxHash } from './addresses';
import { wait } from './market';
import { scenario, type Scenario } from './scenario';
import { ROUTERS } from './servers';
import { createStore } from './store';

export type Balances = Record<AssetId, bigint>;

export interface WalletState {
  balances: Balances;
  /** `${spender}:${asset}` → allowance in base units. */
  allowances: Record<string, bigint>;
  gasPriceGwei: number;
}

const units = (asset: AssetId, value: string) => parseUnits(value, ASSETS[asset].decimals);

export const DEFAULT_BALANCES: Balances = {
  BTC: units('BTC', '0.08410000'),
  ETH: units('ETH', '1.2483'),
  USDT: units('USDT', '4820.55'),
  USDC: units('USDC', '1250'),
  SOL: units('SOL', '38.2'),
  XRP: units('XRP', '2140'),
  ATOM: units('ATOM', '96.5'),
};

export const WALLET_PRESETS = {
  default: DEFAULT_BALANCES,
  lowEth: { ...DEFAULT_BALANCES, ETH: units('ETH', '0.0009') },
} as const;

const GAS_LIMIT = { nativeTransfer: 21_000n, tokenTransfer: 65_000n, routerSwap: 180_000n, approve: 46_000n };

/** Flat fees on chains without a gas market, in the fee coin. */
const FLAT_FEE: Partial<Record<AssetId, string>> = { BTC: '0.000021', SOL: '0.000005', XRP: '0.000012', ATOM: '0.005' };

export const ACCOUNT: Record<AssetId, string> = Object.fromEntries(
  Object.values(ASSETS).map((a) => [a.id, mockAddress(a.chain, 'estuary-user')]),
) as Record<AssetId, string>;

const allowanceKey = (spender: string, asset: AssetId) => `${spender.toLowerCase()}:${asset}`;

/**
 * A simulated wallet and chain. Reads are async with latency, like RPC calls.
 * `onNextConfirm` changes from the dev panel are applied on the confirm re-read.
 */
export class MockWallet {
  readonly state = createStore<WalletState>({
    balances: DEFAULT_BALANCES,
    allowances: {
      [allowanceKey(ROUTERS.tessel, 'USDT')]: units('USDT', '1000'),
    },
    gasPriceGwei: 18,
  });

  constructor(private readonly latencyMs = 700) {}

  /** What the form shows right now, from the last known state. */
  snapshot(quote: Quote): WalletSnapshot {
    return this.snapshotFor(quote.from, quote.settlement);
  }

  /** Same, before a quote exists: assumes a plain deposit transfer. */
  snapshotFor(from: AssetId, settlement: Quote['settlement'] = { kind: 'deposit' }): WalletSnapshot {
    const { balances, allowances, gasPriceGwei } = this.state.get();
    const asset = ASSETS[from];
    const routerToken = settlement.kind === 'router' && asset.standard === 'erc20';
    return {
      balance: balances[asset.id],
      feeBalance: balances[asset.feeAsset],
      allowance: routerToken ? (allowances[allowanceKey(settlement.spender, asset.id)] ?? 0n) : null,
      swapFee: this.fee(from, settlement.kind === 'router' ? 'routerSwap' : 'transfer', gasPriceGwei),
      approveFee: routerToken ? this.fee(from, 'approve', gasPriceGwei) : null,
    };
  }

  /** Fresh read from the chain, as the confirm step does. */
  async read(quote: Quote, signal?: AbortSignal): Promise<WalletSnapshot> {
    await wait(this.latencyMs, signal);
    const changes = scenario.get().onNextConfirm;
    if (changes.networkFee || changes.balance || changes.allowance) {
      this.applyChainChanges(quote, changes);
      scenario.set((s) => ({ ...s, onNextConfirm: { networkFee: false, balance: false, allowance: false } }));
    }
    return this.snapshot(quote);
  }

  async approve(quote: Quote, amount: bigint, fee: bigint): Promise<string> {
    if (quote.settlement.kind !== 'router') throw new Error('Only router quotes need approval');
    const key = allowanceKey(quote.settlement.spender, quote.from);
    await wait(1_600);
    this.state.set((s) => ({
      ...s,
      allowances: { ...s.allowances, [key]: amount },
      balances: this.debit(s.balances, ASSETS[quote.from].feeAsset, fee),
    }));
    return mockTxHash(`approve:${key}:${amount}`);
  }

  /** Broadcasts the send. Uses the plan's sendAmount, the amount the user confirmed. */
  async send(plan: SwapPlan, feeForSwap: bigint): Promise<{ txHash: string; amount: bigint }> {
    await wait(1_200);
    const asset = ASSETS[plan.quote.from];
    this.state.set((s) => ({
      ...s,
      balances: this.debit(this.debit(s.balances, asset.id, plan.sendAmount), asset.feeAsset, feeForSwap),
    }));
    return { txHash: mockTxHash(`send:${plan.quote.quoteId}`), amount: plan.sendAmount };
  }

  credit(asset: AssetId, amount: bigint): void {
    this.state.set((s) => ({ ...s, balances: { ...s.balances, [asset]: s.balances[asset] + amount } }));
  }

  setBalances(balances: Balances): void {
    this.state.set((s) => ({ ...s, balances }));
  }

  private debit(balances: Balances, asset: AssetId, amount: bigint): Balances {
    const next = balances[asset] - amount;
    return { ...balances, [asset]: next > 0n ? next : 0n };
  }

  private fee(asset: AssetId, kind: 'transfer' | 'routerSwap' | 'approve', gasPriceGwei: number): bigint {
    const info = ASSETS[asset];
    const flat = FLAT_FEE[info.feeAsset];
    if (flat) return units(info.feeAsset, flat);
    const gas =
      kind === 'approve'
        ? GAS_LIMIT.approve
        : kind === 'routerSwap'
          ? GAS_LIMIT.routerSwap
          : info.standard === 'erc20'
            ? GAS_LIMIT.tokenTransfer
            : GAS_LIMIT.nativeTransfer;
    return gas * BigInt(Math.round(gasPriceGwei * 1e9));
  }

  private applyChainChanges(quote: Quote, changes: Scenario['onNextConfirm']): void {
    this.state.set((s) => {
      let next = s;
      if (changes.networkFee) next = { ...next, gasPriceGwei: Math.round(next.gasPriceGwei * 1.85) };
      if (changes.balance) {
        // Another transaction from this account landed between quote and confirm.
        const spent = bps(next.balances[quote.from], 900);
        next = { ...next, balances: this.debit(next.balances, quote.from, spent) };
      }
      if (changes.allowance && quote.settlement.kind === 'router') {
        next = { ...next, allowances: { ...next.allowances, [allowanceKey(quote.settlement.spender, quote.from)]: 0n } };
      }
      return next;
    });
  }
}
