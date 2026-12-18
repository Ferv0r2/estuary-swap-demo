import { ASSETS, type AssetId } from './assets';
import { checkFunds, type FundsProblem } from './funds';
import type { FeeLine, Quote } from './quote';

/** What the wallet knows about the chain at one moment, for one quote. */
export interface WalletSnapshot {
  /** Balance of the asset being sent. */
  balance: bigint;
  /** Balance of the coin that pays network fees. */
  feeBalance: bigint;
  /** Router allowance for ERC-20 router swaps; null when no approval applies. */
  allowance: bigint | null;
  /** Network fee of the swap transaction, in the fee coin. */
  swapFee: bigint;
  /** Network fee of an approve transaction, in the fee coin; null when no approval applies. */
  approveFee: bigint | null;
}

export type SwapStep = 'approve' | 'swap';

export interface SwapPlan {
  quote: Quote;
  /** The exact amount the send uses. Always the confirmed quote's amountIn. */
  sendAmount: bigint;
  steps: readonly SwapStep[];
  networkFee: FeeLine;
  funds: FundsProblem | null;
}

export function planSwap(quote: Quote, snapshot: WalletSnapshot): SwapPlan {
  const asset = ASSETS[quote.from];
  const needsApproval = snapshot.allowance !== null && snapshot.allowance < quote.amountIn;
  const fee = snapshot.swapFee + (needsApproval ? (snapshot.approveFee ?? 0n) : 0n);
  return {
    quote,
    sendAmount: quote.amountIn,
    steps: needsApproval ? ['approve', 'swap'] : ['swap'],
    networkFee: { asset: asset.feeAsset, amount: fee },
    funds: checkFunds({
      asset: asset.id,
      amount: quote.amountIn,
      balance: snapshot.balance,
      networkFee: fee,
      feeBalance: snapshot.feeBalance,
    }),
  };
}

export type ChangedField = 'balance' | 'feeBalance' | 'allowance' | 'networkFee';

export interface Change {
  field: ChangedField;
  asset: AssetId;
  before: bigint;
  after: bigint;
}

/**
 * Compares what the user saw on the form with a fresh read at confirm time.
 * Any change means the user must look again before anything is signed.
 */
export function diffSnapshots(quote: Quote, before: WalletSnapshot, after: WalletSnapshot): Change[] {
  const asset = ASSETS[quote.from];
  const feeBefore = planSwap(quote, before).networkFee.amount;
  const feeAfter = planSwap(quote, after).networkFee.amount;
  const candidates: (Change | null)[] = [
    before.balance !== after.balance
      ? { field: 'balance', asset: asset.id, before: before.balance, after: after.balance }
      : null,
    asset.feeAsset !== asset.id && before.feeBalance !== after.feeBalance
      ? { field: 'feeBalance', asset: asset.feeAsset, before: before.feeBalance, after: after.feeBalance }
      : null,
    before.allowance !== null && after.allowance !== null && before.allowance !== after.allowance
      ? { field: 'allowance', asset: asset.id, before: before.allowance, after: after.allowance }
      : null,
    feeBefore !== feeAfter ? { field: 'networkFee', asset: asset.feeAsset, before: feeBefore, after: feeAfter } : null,
  ];
  return candidates.filter((c): c is Change => c !== null);
}
