import { ASSETS } from '../../domain/assets';
import { mulRate, parseUnits } from '../../domain/units';
import type { Adapter } from '../types';

/** Rate-based, fee separate, decimal strings, floating, TTL in seconds. */
export interface KestrelQuote {
  id: string;
  pair: string;
  /** `to` per `from`, before the payout fee. */
  rate: string;
  /** Decimal, in `to`, taken from the payout. */
  fee: string;
  minAmount: string;
  maxAmount: string;
  rateType: 'float';
  ttl: number;
  /** Minutes, as a "low-high" range. */
  eta: string;
}

export interface KestrelTrade {
  id: string;
  payinAddress: string;
  payinExtraId: string | null;
  network: string;
  amountExpectedFrom: string;
}

export const kestrel: Adapter<KestrelQuote, KestrelTrade> = {
  info: {
    id: 'kestrel',
    name: 'Kestrel',
    monogram: 'Ke',
    hue: 32,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'XRP', 'ATOM'],
    quirks: ['Rate, not amount', 'Fee separate, in payout asset', 'Decimal strings', 'TTL in seconds', 'ETA as "10-30" minutes'],
  },
  normalizeQuote(raw, req, receivedAt) {
    const from = ASSETS[req.from];
    const to = ASSETS[req.to];
    const gross = mulRate(req.amountIn, raw.rate, from.decimals, to.decimals);
    const fee = parseUnits(raw.fee, to.decimals);
    const maxMinutes = Number(raw.eta.split('-').at(-1));
    return {
      provider: 'kestrel',
      quoteId: raw.id,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: gross > fee ? gross - fee : 0n,
      fees: [{ asset: req.to, amount: fee }],
      rateType: 'floating',
      limits: { min: parseUnits(raw.minAmount, from.decimals), max: parseUnits(raw.maxAmount, from.decimals) },
      expiresAt: receivedAt + raw.ttl * 1000,
      etaSeconds: maxMinutes * 60,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade(raw, quote) {
    return {
      provider: 'kestrel',
      tradeId: raw.id,
      depositNetwork: raw.network.toLowerCase(),
      depositAddress: raw.payinAddress,
      depositMemo: raw.payinExtraId,
      depositAmount: parseUnits(raw.amountExpectedFrom, ASSETS[quote.from].decimals),
      limits: quote.limits,
    };
  },
};
