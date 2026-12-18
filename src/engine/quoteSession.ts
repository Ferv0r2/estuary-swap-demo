import type { ProviderId, Quote, QuoteRequest } from '../domain/quote';
import type { Provider } from '../providers/types';
import { quoteRoute } from './route';

export type ProviderResult =
  | { status: 'loading'; startedAt: number }
  | { status: 'ok'; quote: Quote; raw: unknown[]; latencyMs: number }
  | { status: 'out-of-range'; quote: Quote; raw: unknown[]; latencyMs: number }
  | { status: 'timeout'; afterMs: number }
  | { status: 'unsupported' }
  | { status: 'error'; message: string };

export type SessionEvent =
  | { type: 'round'; round: number; request: QuoteRequest; aborted: ProviderId[] }
  | { type: 'result'; round: number; provider: ProviderId; result: ProviderResult }
  /** A response for an older round arrived anyway. It is never applied. */
  | { type: 'stale'; round: number; current: number; provider: ProviderId; latencyMs: number };

class TimeoutError extends Error {}

/**
 * Fans one request out to every provider and streams results back.
 *
 * Every new request starts a new round: the previous round's requests are
 * aborted, and any response that still arrives for an old round is reported
 * as stale and dropped, so an older quote can never replace a newer one.
 */
export class QuoteSession {
  /** Number of the latest round issued. */
  private round = 0;
  /** The round whose results may still be applied; null after cancel(). */
  private live: number | null = null;
  private controller: AbortController | null = null;
  private pending = new Set<ProviderId>();

  constructor(
    private readonly providers: readonly Provider[],
    private readonly emit: (event: SessionEvent) => void,
    private readonly timeoutMs = 5_000,
    private readonly now: () => number = Date.now,
  ) {}

  request(req: QuoteRequest): number {
    const aborted = [...this.pending];
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const round = ++this.round;
    this.live = round;
    this.pending = new Set(this.providers.map((p) => p.info.id));
    this.emit({ type: 'round', round, request: req, aborted });
    for (const provider of this.providers) void this.run(provider, req, round, controller.signal);
    return round;
  }

  /** Aborts the current round without starting a new one. Returns the providers that were still pending. */
  cancel(): ProviderId[] {
    const aborted = [...this.pending];
    this.controller?.abort();
    this.controller = null;
    this.pending.clear();
    this.live = null;
    return aborted;
  }

  private async run(provider: Provider, req: QuoteRequest, round: number, signal: AbortSignal): Promise<void> {
    const id = provider.info.id;
    const startedAt = this.now();
    this.emit({ type: 'result', round, provider: id, result: { status: 'loading', startedAt } });

    // One controller per provider request: aborted with its round, or on its own timeout.
    const request = new AbortController();
    const abort = () => request.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => request.abort(new TimeoutError()), this.timeoutMs);

    let result: ProviderResult;
    try {
      const routed = await quoteRoute(provider, req, request.signal);
      const latencyMs = this.now() - startedAt;
      if (!routed) result = { status: 'unsupported' };
      else {
        const { quote, raw } = routed;
        const inRange = quote.amountIn >= quote.limits.min && quote.amountIn <= quote.limits.max;
        result = { status: inRange ? 'ok' : 'out-of-range', quote, raw, latencyMs };
      }
    } catch (error) {
      if (round !== this.live) return; // aborted with its round; nothing to report
      result =
        error instanceof TimeoutError
          ? { status: 'timeout', afterMs: this.timeoutMs }
          : { status: 'error', message: error instanceof Error ? error.message : String(error) };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }

    if (round !== this.live) {
      this.emit({ type: 'stale', round, current: this.round, provider: id, latencyMs: this.now() - startedAt });
      return;
    }
    this.pending.delete(id);
    this.emit({ type: 'result', round, provider: id, result });
  }
}
