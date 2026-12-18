import type { Adapter } from '../types';

/** Smallest units, fee separate, deadline as unix seconds, floating. Sometimes never answers. */
export interface QuillonQuote {
  quote_ref: string;
  /** Gross payout in base units of `to`. */
  estimated_out_base_units: string;
  fee_base_units: string;
  min_in_base_units: string;
  max_in_base_units: string;
  floating: true;
  deadline_unix: number;
  eta_s: number;
}

export interface QuillonTrade {
  trade_ref: string;
  deposit_address: string;
  deposit_chain: string;
  deposit_tag: string | null;
  deposit_base_units: string;
}

export const quillon: Adapter<QuillonQuote, QuillonTrade> = {
  info: {
    id: 'quillon',
    name: 'Quillon',
    monogram: 'Qu',
    hue: 12,
    settlement: 'deposit',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL'],
    quirks: ['Smallest-unit strings', 'Fee separate, in payout asset', 'Deadline as unix seconds', 'Times out under load'],
  },
  normalizeQuote(raw, req) {
    const gross = BigInt(raw.estimated_out_base_units);
    const fee = BigInt(raw.fee_base_units);
    return {
      provider: 'quillon',
      quoteId: raw.quote_ref,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: gross > fee ? gross - fee : 0n,
      fees: [{ asset: req.to, amount: fee }],
      rateType: 'floating',
      limits: { min: BigInt(raw.min_in_base_units), max: BigInt(raw.max_in_base_units) },
      expiresAt: raw.deadline_unix * 1000,
      etaSeconds: raw.eta_s,
      settlement: { kind: 'deposit' },
    };
  },
  normalizeTrade(raw, quote) {
    return {
      provider: 'quillon',
      tradeId: raw.trade_ref,
      depositNetwork: raw.deposit_chain.toLowerCase(),
      depositAddress: raw.deposit_address,
      depositMemo: raw.deposit_tag,
      depositAmount: BigInt(raw.deposit_base_units),
      limits: quote.limits,
    };
  },
};
