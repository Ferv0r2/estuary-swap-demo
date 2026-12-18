import { ASSETS, type AssetId } from './assets';

export interface FundsInput {
  asset: AssetId;
  amount: bigint;
  balance: bigint;
  /** Total network fee for every step (approve + swap), paid in the asset's fee coin. */
  networkFee: bigint;
  /** Balance of the fee coin. Same as `balance` when the asset is its own fee coin. */
  feeBalance: bigint;
}

/** Why a swap can't be paid for. Each cause has a different fix, so each is its own case. */
export type FundsProblem =
  | { kind: 'amount-exceeds-balance'; asset: AssetId; amount: bigint; balance: bigint }
  | { kind: 'fee-exceeds-remainder'; asset: AssetId; amount: bigint; balance: bigint; networkFee: bigint; maxSendable: bigint }
  | { kind: 'fee-account-low'; asset: AssetId; feeAsset: AssetId; feeBalance: bigint; networkFee: bigint; shortfall: bigint };

export function checkFunds(input: FundsInput): FundsProblem | null {
  const { asset, amount, balance, networkFee, feeBalance } = input;
  const feeAsset = ASSETS[asset].feeAsset;

  if (amount > balance) {
    return { kind: 'amount-exceeds-balance', asset, amount, balance };
  }

  if (feeAsset === asset) {
    if (amount + networkFee > balance) {
      const maxSendable = balance > networkFee ? balance - networkFee : 0n;
      return { kind: 'fee-exceeds-remainder', asset, amount, balance, networkFee, maxSendable };
    }
    return null;
  }

  if (networkFee > feeBalance) {
    return { kind: 'fee-account-low', asset, feeAsset, feeBalance, networkFee, shortfall: networkFee - feeBalance };
  }
  return null;
}
