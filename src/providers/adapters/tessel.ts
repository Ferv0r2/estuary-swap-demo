import { ASSETS } from '../../domain/assets';
import { bps, mulRate } from '../../domain/units';
import type { Adapter } from '../types';

/** On-chain router. Terse keys, rate string, fee in basis points, base-unit limits, ETA in blocks. */
export interface TesselQuote {
  q: string;
  /** `to` per `from`, before fee. */
  r: string;
  f_bps: number;
  lo: string;
  hi: string;
  ttl: number;
  mode: 'fixed';
  /** Router contract that pulls the input token. */
  to: string;
  blocks: number;
}

export interface TesselTrade {
  q: string;
  tx: { to: string; chainId: number; data: string };
  amount_base_units: string;
  lo: string;
  hi: string;
}

const SECONDS_PER_BLOCK = 12;
const CHAIN_IDS: Record<number, string> = { 1: 'ethereum', 56: 'bsc', 137: 'polygon' };

export const tessel: Adapter<TesselQuote, TesselTrade> = {
  info: {
    id: 'tessel',
    name: 'Tessel',
    monogram: 'Te',
    hue: 176,
    settlement: 'router',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL'],
    quirks: ['Router contract (needs ERC-20 approval)', 'One-letter keys', 'Fee in basis points', 'ETA in blocks', 'Network as chainId'],
  },
  normalizeQuote(raw, req, receivedAt) {
    const from = ASSETS[req.from];
    const to = ASSETS[req.to];
    const gross = mulRate(req.amountIn, raw.r, from.decimals, to.decimals);
    const fee = bps(gross, raw.f_bps);
    return {
      provider: 'tessel',
      quoteId: raw.q,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: gross - fee,
      fees: [{ asset: req.to, amount: fee }],
      rateType: 'fixed',
      limits: { min: BigInt(raw.lo), max: BigInt(raw.hi) },
      expiresAt: receivedAt + raw.ttl * 1000,
      etaSeconds: raw.blocks * SECONDS_PER_BLOCK,
      settlement: { kind: 'router', spender: raw.to },
    };
  },
  normalizeTrade(raw) {
    return {
      provider: 'tessel',
      tradeId: raw.q,
      depositNetwork: CHAIN_IDS[raw.tx.chainId] ?? `chain-${raw.tx.chainId}`,
      depositAddress: raw.tx.to,
      depositMemo: null,
      depositAmount: BigInt(raw.amount_base_units),
      limits: { min: BigInt(raw.lo), max: BigInt(raw.hi) },
    };
  },
};
