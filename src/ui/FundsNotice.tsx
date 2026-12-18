import { ASSETS, CHAINS } from '../domain/assets';
import type { FundsProblem } from '../domain/funds';
import { ACCOUNT } from '../mock-api/wallet';
import { AssetIcon } from './Avatars';
import { amount, amountWithSymbol, shortAddress, usd } from './format';
import { Alert } from './icons';

/** One message per cause, each with the action that fixes it. */
export function FundsNotice({ problem, onUseAmount }: { problem: FundsProblem; onUseAmount?: (value: bigint) => void }) {
  switch (problem.kind) {
    case 'amount-exceeds-balance':
      return (
        <div className="notice notice-error" role="alert" data-testid="funds-amount">
          <Alert size={16} className="notice-icon" />
          <div className="notice-body">
            <p className="notice-title">Amount is more than your {problem.asset} balance</p>
            <p className="muted">
              You have <span className="num">{amountWithSymbol(problem.balance, problem.asset)}</span>. Lower the amount or top up.
            </p>
            {onUseAmount && (
              <button type="button" className="chip-btn" onClick={() => onUseAmount(problem.balance)}>
                Use full balance
              </button>
            )}
          </div>
        </div>
      );
    case 'fee-exceeds-remainder':
      return (
        <div className="notice notice-error" role="alert" data-testid="funds-fee-remainder">
          <Alert size={16} className="notice-icon" />
          <div className="notice-body">
            <p className="notice-title">Leave room for the network fee</p>
            <p className="muted">
              The fee of <span className="num">{amountWithSymbol(problem.networkFee, problem.asset)}</span> is paid from the same{' '}
              {problem.asset} balance. The most you can swap is <span className="num">{amountWithSymbol(problem.maxSendable, problem.asset)}</span>.
            </p>
            {onUseAmount && problem.maxSendable > 0n && (
              <button type="button" className="chip-btn" onClick={() => onUseAmount(problem.maxSendable)}>
                Swap {amount(problem.maxSendable, problem.asset)} {problem.asset}
              </button>
            )}
          </div>
        </div>
      );
    case 'fee-account-low': {
      const feeAsset = ASSETS[problem.feeAsset];
      return (
        <div className="notice notice-error" role="alert" data-testid="funds-fee-account">
          <Alert size={16} className="notice-icon" />
          <div className="notice-body">
            <p className="notice-title">
              Not enough {problem.feeAsset} to pay the network fee
            </p>
            <p className="muted">
              {problem.asset} on {CHAINS[feeAsset.chain].name} pays fees in {problem.feeAsset}. Add{' '}
              <span className="num">{amountWithSymbol(problem.shortfall, problem.feeAsset)}</span> to this account, then try again.
            </p>
            <div className="fee-account">
              <AssetIcon asset={problem.feeAsset} size={32} />
              <div className="fee-account-main">
                <span>{problem.feeAsset} account · {CHAINS[feeAsset.chain].name}</span>
                <span className="tiny muted mono">{shortAddress(ACCOUNT[problem.feeAsset])}</span>
              </div>
              <div className="fee-account-nums">
                <span className="num">{amountWithSymbol(problem.feeBalance, problem.feeAsset)}</span>
                <span className="tiny muted num">
                  needs {amount(problem.networkFee, problem.feeAsset)} · {usd(problem.networkFee, problem.feeAsset)}
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    }
  }
}
