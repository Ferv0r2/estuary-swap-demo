import { ASSETS, type AssetId } from '../../domain/assets';
import { numberToDecimal, parseUnits } from '../../domain/units';
import type { Adapter } from '../types';

/** On-chain router. JSON floats, net output, fee in input asset, expiry as epoch ms. */
export interface PellucidQuote {
  quoteId: string;
  amountIn: number;
  /** Net of the protocol fee. */
  amountOutExpected: number;
  protocolFee: { amount: number; token: string };
  rate: 'fixed';
  validUntil: number;
  minInput: number;
  maxInput: number;
  routerAddress: string;
  estimatedSeconds: number;
}

export interface PellucidTrade {
  quoteId: string;
  transaction: { to: string; network: string };
  input: { amount: number };
  minInput: number;
  maxInput: number;
}

export const pellucid: Adapter<PellucidQuote, PellucidTrade> = {
  info: {
    id: 'pellucid',
    name: 'Pellucid',
    monogram: 'Pe',
    hue: 330,
    settlement: 'router',
    assets: ['BTC', 'ETH', 'USDT', 'USDC', 'SOL'],
    quirks: ['Router contract (needs ERC-20 approval)', 'JSON floats', 'Fee in input asset', 'Expiry as epoch ms'],
  },
  normalizeQuote(raw, req) {
    const from = ASSETS[req.from];
    const to = ASSETS[req.to];
    const feeAsset = raw.protocolFee.token as AssetId;
    return {
      provider: 'pellucid',
      quoteId: raw.quoteId,
      from: req.from,
      to: req.to,
      route: [req.from, req.to],
      amountIn: req.amountIn,
      amountOut: parseUnits(numberToDecimal(raw.amountOutExpected), to.decimals),
      fees: [{ asset: feeAsset, amount: parseUnits(numberToDecimal(raw.protocolFee.amount), ASSETS[feeAsset].decimals) }],
      rateType: 'fixed',
      limits: {
        min: parseUnits(numberToDecimal(raw.minInput), from.decimals),
        max: parseUnits(numberToDecimal(raw.maxInput), from.decimals),
      },
      expiresAt: raw.validUntil,
      etaSeconds: raw.estimatedSeconds,
      settlement: { kind: 'router', spender: raw.routerAddress },
    };
  },
  normalizeTrade(raw, quote) {
    const decimals = ASSETS[quote.from].decimals;
    return {
      provider: 'pellucid',
      tradeId: raw.quoteId,
      depositNetwork: raw.transaction.network.toLowerCase(),
      depositAddress: raw.transaction.to,
      depositMemo: null,
      depositAmount: parseUnits(numberToDecimal(raw.input.amount), decimals),
      limits: {
        min: parseUnits(numberToDecimal(raw.minInput), decimals),
        max: parseUnits(numberToDecimal(raw.maxInput), decimals),
      },
    };
  },
};
