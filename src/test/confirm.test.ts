import { afterEach, describe, expect, it } from 'vitest';
import { diffSnapshots, planSwap } from '../domain/confirm';
import { DEFAULT_SCENARIO, scenario } from '../mock-api/scenario';
import { DEFAULT_BALANCES, MockWallet } from '../mock-api/wallet';
import { quote, ROUTER } from './fixtures';

const routerQuote = quote({ provider: 'tessel', settlement: { kind: 'router', spender: ROUTER } });

function armNextConfirm(changes: Partial<typeof DEFAULT_SCENARIO.onNextConfirm>) {
  scenario.set({ ...DEFAULT_SCENARIO, onNextConfirm: { ...DEFAULT_SCENARIO.onNextConfirm, ...changes } });
}

describe('confirm re-reads balance, allowance and fee', () => {
  afterEach(() => scenario.set(DEFAULT_SCENARIO));

  it('reports no changes when the chain did not move', async () => {
    const wallet = new MockWallet(0);
    const before = wallet.snapshot(routerQuote);
    expect(diffSnapshots(routerQuote, before, await wallet.read(routerQuote))).toEqual([]);
  });

  it('detects a network fee change, with old and new values', async () => {
    const wallet = new MockWallet(0);
    const before = wallet.snapshot(routerQuote);
    armNextConfirm({ networkFee: true });
    const changes = diffSnapshots(routerQuote, before, await wallet.read(routerQuote));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ field: 'networkFee', asset: 'ETH' });
    expect(changes[0]!.after).toBeGreaterThan(changes[0]!.before);
  });

  it('detects a balance change', async () => {
    const wallet = new MockWallet(0);
    const before = wallet.snapshot(routerQuote);
    armNextConfirm({ balance: true });
    const changes = diffSnapshots(routerQuote, before, await wallet.read(routerQuote));
    expect(changes).toEqual([expect.objectContaining({ field: 'balance', asset: 'USDT', before: DEFAULT_BALANCES.USDT })]);
    expect(changes[0]!.after).toBeLessThan(DEFAULT_BALANCES.USDT);
  });

  it('detects a revoked allowance and inserts an Approve step', async () => {
    const wallet = new MockWallet(0);
    const smallQuote = { ...routerQuote, amountIn: 500_000_000n }; // 500 USDT, covered by the 1,000 USDT allowance
    const before = wallet.snapshot(smallQuote);
    expect(planSwap(smallQuote, before).steps).toEqual(['swap']);

    armNextConfirm({ allowance: true });
    const after = await wallet.read(smallQuote);
    const fields = diffSnapshots(smallQuote, before, after).map((c) => c.field);
    expect(fields).toContain('allowance');
    expect(fields).toContain('networkFee'); // the approve transaction now costs gas too
    expect(planSwap(smallQuote, after).steps).toEqual(['approve', 'swap']);
  });

  it('applies armed changes once, so a second confirm sees a stable chain', async () => {
    const wallet = new MockWallet(0);
    armNextConfirm({ networkFee: true });
    const first = await wallet.read(routerQuote);
    expect(diffSnapshots(routerQuote, first, await wallet.read(routerQuote))).toEqual([]);
  });
});

describe('approval and the amount sent', () => {
  it('asks for approval only when the router allowance is short', () => {
    const wallet = new MockWallet(0);
    // 2,500 USDT against a 1,000 USDT allowance.
    expect(planSwap(routerQuote, wallet.snapshot(routerQuote)).steps).toEqual(['approve', 'swap']);
    // Deposit-style providers never need an allowance.
    expect(planSwap(quote(), wallet.snapshot(quote())).steps).toEqual(['swap']);
  });

  it('sends exactly the confirmed amount and debits exactly that', async () => {
    const wallet = new MockWallet(0);
    const q = quote({ amountIn: 1_234_567_890n });
    const plan = planSwap(q, await wallet.read(q));
    const fee = plan.networkFee.amount;
    const sent = await wallet.send(plan, fee);
    expect(sent.amount).toBe(1_234_567_890n);
    expect(wallet.state.get().balances.USDT).toBe(DEFAULT_BALANCES.USDT - 1_234_567_890n);
    expect(wallet.state.get().balances.ETH).toBe(DEFAULT_BALANCES.ETH - fee);
  });
});
