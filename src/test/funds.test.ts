import { describe, expect, it } from 'vitest';
import { checkFunds } from '../domain/funds';

const ETH = (n: string) => BigInt(Math.round(Number(n) * 1e6)) * 10n ** 12n;

describe('insufficient funds, split by cause', () => {
  it('1. amount exceeds the balance', () => {
    const problem = checkFunds({ asset: 'USDT', amount: 5_000_000_000n, balance: 4_820_550_000n, networkFee: ETH('0.002'), feeBalance: ETH('1') });
    expect(problem).toMatchObject({ kind: 'amount-exceeds-balance', balance: 4_820_550_000n });
  });

  it('2. balance covers the amount but not amount + fee, and says how much can be sent', () => {
    const problem = checkFunds({ asset: 'ETH', amount: ETH('1.2483'), balance: ETH('1.2483'), networkFee: ETH('0.0004'), feeBalance: ETH('1.2483') });
    expect(problem).toEqual({
      kind: 'fee-exceeds-remainder',
      asset: 'ETH',
      amount: ETH('1.2483'),
      balance: ETH('1.2483'),
      networkFee: ETH('0.0004'),
      maxSendable: ETH('1.2479'),
    });
  });

  it('3. the native fee account is too low for a token swap, with its balance and shortfall', () => {
    const problem = checkFunds({ asset: 'USDT', amount: 2_500_000_000n, balance: 4_820_550_000n, networkFee: ETH('0.0029'), feeBalance: ETH('0.0009') });
    expect(problem).toEqual({
      kind: 'fee-account-low',
      asset: 'USDT',
      feeAsset: 'ETH',
      feeBalance: ETH('0.0009'),
      networkFee: ETH('0.0029'),
      shortfall: ETH('0.002'),
    });
  });

  it('a token swap never reports case 2: its fee is not paid from the token balance', () => {
    const problem = checkFunds({ asset: 'USDT', amount: 4_820_550_000n, balance: 4_820_550_000n, networkFee: ETH('0.002'), feeBalance: ETH('1') });
    expect(problem).toBeNull();
  });

  it('passes when amount and fee are both covered', () => {
    expect(checkFunds({ asset: 'ETH', amount: ETH('1'), balance: ETH('1.2483'), networkFee: ETH('0.0004'), feeBalance: ETH('1.2483') })).toBeNull();
  });
});
