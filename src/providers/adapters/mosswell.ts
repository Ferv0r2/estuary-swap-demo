import { ASSETS, type AssetId } from '../../domain/assets';
import { parseUnits } from '../../domain/units';
import type { Adapter } from '../types';

interface Money {
  value: string;
  unit: string;
}

/** Money objects with units, fee list in mixed assets, net output, ISO expiry, limits as range. */
export interface MosswellQuote {
  id: string;
  amounts: { in: Money; out: Money };
  fees: { type: 'service' | 'network'; value: string; unit: string }[];
  fixed: boolean;
  expires: string;
  range: { min: Money; max: Money };
  durationSeconds: number;
}

export interface MosswellTrade {
  id: string;
  payIn: { address: string; network: string; memo: string | null; amount: Money };
}

function money(m: Money): bigint {
  return parseUnits(m.value, ASSETS[m.unit as AssetId].decimals);
}

export const mosswell: Adapter<MosswellQuote, MosswellTrade> = {
  info: {
    id: 'mosswell',
    name: 'Mosswell',
    monogram: 'Mo',
    hue: 96,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'XRP', 'ATOM'],
    quirks: ['{ value, unit } money objects', 'Fee list in mixed assets', 'Output already net', 'Limits as range.min/max'],
  },
  normalizeQuote(raw, req) {
    return {
      provider: 'mosswell',
      quoteId: raw.id,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: money(raw.amounts.out),
      fees: raw.fees.map((f) => ({ asset: f.unit as AssetId, amount: money(f) })),
      rateType: raw.fixed ? 'fixed' : 'floating',
      limits: { min: money(raw.range.min), max: money(raw.range.max) },
      expiresAt: Date.parse(raw.expires),
      etaSeconds: raw.durationSeconds,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade(raw, quote) {
    return {
      provider: 'mosswell',
      tradeId: raw.id,
      depositNetwork: raw.payIn.network.toLowerCase(),
      depositAddress: raw.payIn.address,
      depositMemo: raw.payIn.memo,
      depositAmount: money(raw.payIn.amount),
      limits: quote.limits,
    };
  },
};
