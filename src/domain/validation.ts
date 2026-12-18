import { ASSETS, CHAINS, type AssetId, type Chain } from './assets';
import { chainFromNetworkName, type Quote, type Trade } from './quote';

/** Known ways a provider's trade response breaks its own spec. Each one would lose or strand funds. */
export type Violation =
  | { kind: 'wrong-network'; asset: AssetId; expected: Chain; reported: string; address: string }
  | { kind: 'missing-memo'; asset: AssetId; memoLabel: string }
  | { kind: 'amount-out-of-limits'; asset: AssetId; amount: bigint; min: bigint; max: bigint }
  | { kind: 'amount-mismatch'; asset: AssetId; confirmed: bigint; requested: bigint };

/**
 * Runs before anything is signed. Returns the first violation, or null when the
 * trade is safe to send for the confirmed quote.
 */
export function findViolation(trade: Trade, quote: Quote): Violation | null {
  const asset = ASSETS[quote.from];

  const reportedChain = chainFromNetworkName(trade.depositNetwork);
  const addressFits = CHAINS[asset.chain].addressPattern.test(trade.depositAddress);
  if (reportedChain !== asset.chain || !addressFits) {
    return {
      kind: 'wrong-network',
      asset: asset.id,
      expected: asset.chain,
      reported: trade.depositNetwork,
      address: trade.depositAddress,
    };
  }

  if (asset.memo && quote.settlement.kind === 'deposit' && !trade.depositMemo?.trim()) {
    return { kind: 'missing-memo', asset: asset.id, memoLabel: asset.memo.label };
  }

  if (trade.depositAmount < trade.limits.min || trade.depositAmount > trade.limits.max) {
    return {
      kind: 'amount-out-of-limits',
      asset: asset.id,
      amount: trade.depositAmount,
      min: trade.limits.min,
      max: trade.limits.max,
    };
  }

  if (trade.depositAmount !== quote.amountIn) {
    return { kind: 'amount-mismatch', asset: asset.id, confirmed: quote.amountIn, requested: trade.depositAmount };
  }

  return null;
}
