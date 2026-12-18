import { ASSETS } from '../../domain/assets';
import { bps, mulRate, numberToDecimal, parseUnits } from '../../domain/units';
import type { Adapter } from '../types';

/** JSON numbers, rate-based, percentage fee taken from payout, ISO expiry. */
export interface OrreryQuote {
  data: {
    reference: string;
    price: number;
    /** Percent of the gross payout. */
    serviceFeePct: number;
    kind: 'floating';
    minimumDeposit: number;
    maximumDeposit: number;
    expiresAt: string;
    estimatedSeconds: number;
  };
}

export interface OrreryTrade {
  data: { reference: string; depositAddress: string; chain: string; memo?: string; expectedDeposit: number };
}

export const orrery: Adapter<OrreryQuote, OrreryTrade> = {
  info: {
    id: 'orrery',
    name: 'Orrery',
    monogram: 'Or',
    hue: 268,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'SOL', 'XRP', 'ATOM'],
    quirks: ['JSON floats', 'Rate, not amount', 'Fee as % of payout', 'ISO 8601 expiry', 'Limits named min/maximumDeposit'],
  },
  normalizeQuote({ data }, req) {
    const from = ASSETS[req.from];
    const to = ASSETS[req.to];
    const gross = mulRate(req.amountIn, numberToDecimal(data.price), from.decimals, to.decimals);
    const fee = bps(gross, data.serviceFeePct * 100);
    return {
      provider: 'orrery',
      quoteId: data.reference,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: gross - fee,
      fees: [{ asset: req.to, amount: fee }],
      rateType: 'floating',
      limits: {
        min: parseUnits(numberToDecimal(data.minimumDeposit), from.decimals),
        max: parseUnits(numberToDecimal(data.maximumDeposit), from.decimals),
      },
      expiresAt: Date.parse(data.expiresAt),
      etaSeconds: data.estimatedSeconds,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade({ data }, quote) {
    return {
      provider: 'orrery',
      tradeId: data.reference,
      depositNetwork: data.chain.toLowerCase(),
      depositAddress: data.depositAddress,
      depositMemo: data.memo ?? null,
      depositAmount: parseUnits(numberToDecimal(data.expectedDeposit), ASSETS[quote.from].decimals),
      limits: quote.limits,
    };
  },
};
