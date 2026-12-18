import type { Adapter } from '../types';

/** Absolute amount, fee included, smallest-unit strings, fixed rate, TTL in seconds. */
export interface HalcyonQuote {
  result: {
    quote_id: string;
    amount_from: string;
    /** Base units of `to`, fees already deducted. */
    amount_to: string;
    fee_included: true;
    fee_to: string;
    fixed: true;
    valid_for_sec: number;
    limits: { from_min: string; from_max: string };
    eta_minutes: number;
  };
}

export interface HalcyonTrade {
  result: {
    order_id: string;
    deposit: { address: string; network: string; tag: string | null };
    amount_from: string;
    limits: { from_min: string; from_max: string };
  };
}

export const halcyon: Adapter<HalcyonQuote, HalcyonTrade> = {
  info: {
    id: 'halcyon',
    name: 'Halcyon',
    monogram: 'Ha',
    hue: 200,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'XRP'],
    quirks: ['Absolute amount', 'Fee included', 'Smallest-unit strings', 'Fixed rate', 'Envelope: result.*'],
  },
  normalizeQuote({ result }, req, receivedAt) {
    return {
      provider: 'halcyon',
      quoteId: result.quote_id,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: BigInt(result.amount_to),
      fees: [{ asset: req.to, amount: BigInt(result.fee_to) }],
      rateType: 'fixed',
      limits: { min: BigInt(result.limits.from_min), max: BigInt(result.limits.from_max) },
      expiresAt: receivedAt + result.valid_for_sec * 1000,
      etaSeconds: result.eta_minutes * 60,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade({ result }) {
    return {
      provider: 'halcyon',
      tradeId: result.order_id,
      depositNetwork: result.deposit.network.toLowerCase(),
      depositAddress: result.deposit.address,
      depositMemo: result.deposit.tag,
      depositAmount: BigInt(result.amount_from),
      limits: { min: BigInt(result.limits.from_min), max: BigInt(result.limits.from_max) },
    };
  },
};
