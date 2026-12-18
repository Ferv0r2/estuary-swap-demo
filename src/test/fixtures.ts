import type { Quote, Trade } from '../domain/quote';

export const USER_ETH_DEPOSIT = '0x4b0897b0513fdc7c541b6d9d7e929c4e5364d2db';
export const ROUTER = '0x7e55e1a0c4f3b2d9e8a1c6b5f4d3e2a1b0c9d8e7';

export function quote(overrides: Partial<Quote> = {}): Quote {
  return {
    provider: 'lanternfish',
    quoteId: 'q1',
    from: 'USDT',
    to: 'BTC',
    route: ['USDT', 'BTC'],
    amountIn: 2_500_000_000n,
    amountOut: 3_888_440n,
    fees: [],
    rateType: 'floating',
    limits: { min: 40_000_000n, max: 60_000_000_000n },
    expiresAt: Date.now() + 30_000,
    etaSeconds: 1_200,
    settlement: { kind: 'deposit' },
    ...overrides,
  };
}

export function trade(overrides: Partial<Trade> = {}): Trade {
  return {
    provider: 'lanternfish',
    tradeId: 't1',
    depositNetwork: 'erc20',
    depositAddress: USER_ETH_DEPOSIT,
    depositMemo: null,
    depositAmount: 2_500_000_000n,
    limits: { min: 40_000_000n, max: 60_000_000_000n },
    ...overrides,
  };
}
