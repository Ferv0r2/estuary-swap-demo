import { describe, expect, it } from 'vitest';
import type { ProviderId, Quote, QuoteRequest } from '../domain/quote';
import { QuoteSession, type SessionEvent } from '../engine/quoteSession';
import type { Provider } from '../providers/types';
import { quote as makeQuote } from './fixtures';

interface Call {
  req: QuoteRequest;
  signal: AbortSignal;
  resolve: () => void;
}

/** A provider whose responses the test releases by hand. */
function manualProvider(id: ProviderId, opts: { ignoresAbort?: boolean } = {}) {
  const calls: Call[] = [];
  const provider: Provider = {
    info: { id, name: id, monogram: 'Xx', hue: 0, settlement: 'deposit', assets: ['USDT', 'BTC'], quirks: [] },
    supports: () => true,
    quote: (req, signal) =>
      new Promise((resolve, reject) => {
        const quote: Quote = makeQuote({ provider: id, amountIn: req.amountIn, quoteId: `${id}-${req.amountIn}` });
        calls.push({ req, signal, resolve: () => resolve({ raw: {}, quote }) });
        if (!opts.ignoresAbort) signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    createTrade: () => Promise.reject(new Error('not used')),
  };
  return { provider, calls };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const req = (amount: bigint): QuoteRequest => ({ from: 'USDT', to: 'BTC', amountIn: amount });

describe('stale-response guard', () => {
  it('aborts in-flight requests when the amount changes', async () => {
    const a = manualProvider('kestrel');
    const session = new QuoteSession([a.provider], () => {});
    session.request(req(1_000_000_000n));
    session.request(req(2_000_000_000n));
    await flush();
    expect(a.calls[0]!.signal.aborted).toBe(true);
    expect(a.calls[1]!.signal.aborted).toBe(false);
  });

  it('drops a late answer from an older round, even from a provider that ignores abort', async () => {
    const slow = manualProvider('orrery', { ignoresAbort: true });
    const events: SessionEvent[] = [];
    const session = new QuoteSession([slow.provider], (e) => events.push(e));

    session.request(req(1_000_000_000n)); // round 1
    session.request(req(2_000_000_000n)); // round 2: user typed a new amount
    slow.calls[1]!.resolve(); // round 2 answers first
    await flush();
    slow.calls[0]!.resolve(); // round 1 answers late
    await flush();

    const applied = events.filter((e) => e.type === 'result' && e.result.status === 'ok');
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ round: 2, result: { quote: { amountIn: 2_000_000_000n } } });
    expect(events.at(-1)).toMatchObject({ type: 'stale', round: 1, current: 2, provider: 'orrery' });
  });

  it('applies a slow answer that is still for the current round', async () => {
    const slow = manualProvider('orrery', { ignoresAbort: true });
    const events: SessionEvent[] = [];
    const session = new QuoteSession([slow.provider], (e) => events.push(e));
    session.request(req(1_000_000_000n));
    slow.calls[0]!.resolve();
    await flush();
    expect(events.at(-1)).toMatchObject({ type: 'result', round: 1, result: { status: 'ok' } });
    expect(events.some((e) => e.type === 'stale')).toBe(false);
  });

  it('marks a provider that never answers as timed out', async () => {
    const silent = manualProvider('quillon');
    const events: SessionEvent[] = [];
    const session = new QuoteSession([silent.provider], (e) => events.push(e), 20);
    session.request(req(1_000_000_000n));
    await new Promise((r) => setTimeout(r, 40));
    expect(events.at(-1)).toMatchObject({ type: 'result', provider: 'quillon', result: { status: 'timeout' } });
    expect(silent.calls[0]!.signal.aborted).toBe(true);
  });
});
