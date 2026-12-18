import { ASSETS } from '../../domain/assets';
import { parseUnits } from '../../domain/units';
import type { Adapter } from '../types';

/** Gross amount plus separate payout fee, decimal strings, TTL in ms. Trade responses sometimes break spec. */
export interface LanternfishQuote {
  quote: {
    token: string;
    from_amount: string;
    to_amount_gross: string;
    payout_fee: string;
    fixed: boolean;
    ttl_ms: number;
    limits: { deposit_min: string; deposit_max: string };
    eta: { min: number; max: number };
  };
}

export interface LanternfishTrade {
  trade: {
    token: string;
    deposit: { address: string; network: string; memo: string | null };
    amount: string;
    limits: { deposit_min: string; deposit_max: string };
  };
}

export const lanternfish: Adapter<LanternfishQuote, LanternfishTrade> = {
  info: {
    id: 'lanternfish',
    name: 'Lanternfish',
    monogram: 'La',
    hue: 52,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'XRP', 'ATOM'],
    quirks: ['Gross amount + payout fee', 'Decimal strings', 'TTL in milliseconds', 'Trade response sometimes breaks spec'],
  },
  normalizeQuote({ quote }, req, receivedAt) {
    const from = ASSETS[req.from];
    const to = ASSETS[req.to];
    const gross = parseUnits(quote.to_amount_gross, to.decimals);
    const fee = parseUnits(quote.payout_fee, to.decimals);
    return {
      provider: 'lanternfish',
      quoteId: quote.token,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: gross > fee ? gross - fee : 0n,
      fees: [{ asset: req.to, amount: fee }],
      rateType: quote.fixed ? 'fixed' : 'floating',
      limits: {
        min: parseUnits(quote.limits.deposit_min, from.decimals),
        max: parseUnits(quote.limits.deposit_max, from.decimals),
      },
      expiresAt: receivedAt + quote.ttl_ms,
      etaSeconds: quote.eta.max * 60,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade({ trade }, quote) {
    const decimals = ASSETS[quote.from].decimals;
    return {
      provider: 'lanternfish',
      tradeId: trade.token,
      depositNetwork: trade.deposit.network.toLowerCase(),
      depositAddress: trade.deposit.address,
      depositMemo: trade.deposit.memo,
      depositAmount: parseUnits(trade.amount, decimals),
      limits: {
        min: parseUnits(trade.limits.deposit_min, decimals),
        max: parseUnits(trade.limits.deposit_max, decimals),
      },
    };
  },
};
