import { ASSETS } from '../../domain/assets';
import { parseUnits } from '../../domain/units';
import type { Adapter } from '../types';

/** Absolute amount, fee included, decimal strings, fixed, ISO expiry, limits as bounds. */
export interface BrambleQuote {
  quoteId: string;
  fromAmount: string;
  /** Decimal, fees already deducted. */
  toAmount: string;
  includesFees: true;
  feeBreakdown: { service: string };
  rateMode: 'FIXED';
  bounds: { lower: string; upper: string };
  expiry: string;
  etaMinutes: [number, number];
}

export interface BrambleTrade {
  order: {
    id: string;
    pay: { address: string; network: string; memo: string | null; amount: string };
    bounds: { lower: string; upper: string };
  };
}

export const bramble: Adapter<BrambleQuote, BrambleTrade> = {
  info: {
    id: 'bramble',
    name: 'Bramble',
    monogram: 'Br',
    hue: 142,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'XRP', 'ATOM'],
    quirks: ['Absolute amount', 'Fee included', 'Decimal strings', 'Limits as bounds.lower/upper', 'ISO 8601 expiry'],
  },
  normalizeQuote(raw, req) {
    const from = ASSETS[req.from];
    const to = ASSETS[req.to];
    return {
      provider: 'bramble',
      quoteId: raw.quoteId,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: parseUnits(raw.toAmount, to.decimals),
      fees: [{ asset: req.to, amount: parseUnits(raw.feeBreakdown.service, to.decimals) }],
      rateType: 'fixed',
      limits: { min: parseUnits(raw.bounds.lower, from.decimals), max: parseUnits(raw.bounds.upper, from.decimals) },
      expiresAt: Date.parse(raw.expiry),
      etaSeconds: raw.etaMinutes[1] * 60,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade({ order }, quote) {
    const decimals = ASSETS[quote.from].decimals;
    return {
      provider: 'bramble',
      tradeId: order.id,
      depositNetwork: order.pay.network.toLowerCase(),
      depositAddress: order.pay.address,
      depositMemo: order.pay.memo,
      depositAmount: parseUnits(order.pay.amount, decimals),
      limits: { min: parseUnits(order.bounds.lower, decimals), max: parseUnits(order.bounds.upper, decimals) },
    };
  },
};
