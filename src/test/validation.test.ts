import { afterEach, describe, expect, it, vi } from 'vitest';
import { findViolation } from '../domain/validation';
import { scenario, DEFAULT_SCENARIO, type ForcedViolation } from '../mock-api/scenario';
import { PROVIDER_BY_ID } from '../providers/registry';
import { quote, trade } from './fixtures';

describe('pre-send validation of trade responses', () => {
  it('passes a trade that matches the confirmed quote', () => {
    expect(findViolation(trade(), quote())).toBeNull();
  });

  it('blocks a deposit address on a different network, even when the address looks valid', () => {
    expect(findViolation(trade({ depositNetwork: 'bsc' }), quote())).toMatchObject({
      kind: 'wrong-network',
      expected: 'ethereum',
      reported: 'bsc',
    });
  });

  it('blocks an address that does not fit the asset chain, whatever the network label says', () => {
    const btcAddressForUsdt = trade({ depositAddress: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4' });
    expect(findViolation(btcAddressForUsdt, quote())).toMatchObject({ kind: 'wrong-network' });
  });

  it('blocks a deposit with no memo/tag for an asset that needs one', () => {
    const xrpQuote = quote({ from: 'XRP', amountIn: 1_000_000_000n, limits: { min: 1n, max: 10n ** 12n } });
    const xrpTrade = trade({
      depositNetwork: 'xrp',
      depositAddress: 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH',
      depositMemo: null,
      depositAmount: 1_000_000_000n,
      limits: { min: 1n, max: 10n ** 12n },
    });
    expect(findViolation(xrpTrade, xrpQuote)).toMatchObject({ kind: 'missing-memo', memoLabel: 'Destination tag' });
    expect(findViolation({ ...xrpTrade, depositMemo: '104829331' }, xrpQuote)).toBeNull();
  });

  it("blocks an amount outside the provider's own limits", () => {
    const tooLarge = trade({ limits: { min: 40_000_000n, max: 2_000_000_000n } });
    expect(findViolation(tooLarge, quote())).toMatchObject({
      kind: 'amount-out-of-limits',
      amount: 2_500_000_000n,
      max: 2_000_000_000n,
    });
  });

  it('blocks a trade asking for a different amount than the user confirmed', () => {
    expect(findViolation(trade({ depositAmount: 2_500_100_000n }), quote())).toMatchObject({
      kind: 'amount-mismatch',
      confirmed: 2_500_000_000n,
      requested: 2_500_100_000n,
    });
  });
});

describe('misbehaving provider end to end (mock API → adapter → validation)', () => {
  afterEach(() => {
    scenario.set(DEFAULT_SCENARIO);
    vi.useRealTimers();
  });

  async function lanternfishTrade(forced: ForcedViolation | 'none', from: 'USDT' | 'XRP') {
    vi.useFakeTimers();
    scenario.set({ ...DEFAULT_SCENARIO, lanternfishViolation: forced });
    const provider = PROVIDER_BY_ID.lanternfish;
    const amountIn = from === 'USDT' ? 2_500_000_000n : 1_000_000_000n;
    const signal = new AbortController().signal;
    const pending = provider.quote({ from, to: 'BTC', amountIn }, signal);
    await vi.runAllTimersAsync();
    const { quote: q } = await pending;
    const tradePending = provider.createTrade(q, signal);
    await vi.runAllTimersAsync();
    const { trade: t } = await tradePending;
    return findViolation(t, q);
  }

  it.each([
    ['wrong-network', 'USDT'],
    ['missing-memo', 'XRP'],
    ['amount-out-of-limits', 'USDT'],
  ] as const)('blocks Lanternfish when it returns %s', async (kind, from) => {
    expect(await lanternfishTrade(kind, from)).toMatchObject({ kind });
  });

  it('lets a well-formed Lanternfish trade through', async () => {
    expect(await lanternfishTrade('none', 'XRP')).toBeNull();
  });
});
