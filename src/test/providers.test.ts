import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASSETS, type AssetId } from '../domain/assets';
import { toNumber } from '../domain/units';
import { quoteRoute } from '../engine/route';
import { DEFAULT_SCENARIO, scenario } from '../mock-api/scenario';
import { PROVIDERS } from '../providers/registry';

async function routed(from: AssetId, to: AssetId, amount: string) {
  vi.useFakeTimers();
  scenario.set({ ...DEFAULT_SCENARIO, quillonTimeouts: 'never' });
  const amountIn = BigInt(Math.round(Number(amount) * 10 ** ASSETS[from].decimals));
  const signal = new AbortController().signal;
  const pending = Promise.all(PROVIDERS.map((p) => quoteRoute(p, { from, to, amountIn }, signal)));
  await vi.runAllTimersAsync();
  return pending;
}

describe('all nine providers through their adapters', () => {
  afterEach(() => {
    scenario.set(DEFAULT_SCENARIO);
    vi.useRealTimers();
  });

  it('agree on units: every net amount is within 1.5% of the mock mid price', async () => {
    const results = await routed('USDT', 'BTC', '2500');
    const mid = 2500 / ASSETS.BTC.usd;
    for (const r of results) {
      expect(r).not.toBeNull();
      const out = toNumber(r!.quote.amountOut, 8);
      expect(out / mid).toBeGreaterThan(0.985);
      expect(out / mid).toBeLessThan(1);
    }
  });

  it('routes a pair with no direct market through USDT', async () => {
    const results = (await routed('XRP', 'SOL', '1000')).filter((r) => r !== null);
    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.quote.route).toEqual(['XRP', 'USDT', 'SOL']);
      expect(r.raw).toHaveLength(2);
      const out = toNumber(r.quote.amountOut, 9);
      const mid = (1000 * ASSETS.XRP.usd) / ASSETS.SOL.usd;
      expect(out / mid).toBeGreaterThan(0.97);
    }
  });
});
