import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProviderId, QuoteRequest } from '../domain/quote';
import { QuoteSession, type ProviderResult, type SessionEvent } from '../engine/quoteSession';
import { PROVIDER_BY_ID, PROVIDERS } from '../providers/registry';
import { amountWithSymbol } from './format';

export const QUOTE_REFRESH_MS = 30_000;
const DEBOUNCE_MS = 350;

export interface LogEntry {
  id: number;
  at: number;
  tone: 'muted' | 'info' | 'warn' | 'error';
  text: string;
}

export type Results = Partial<Record<ProviderId, ProviderResult>>;

const name = (id: ProviderId) => PROVIDER_BY_ID[id].info.name;
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/**
 * Streams quotes for the current request. A new amount or pair aborts the
 * round in flight at once, then requests again after a short debounce.
 * Quotes refresh every 30 s unless paused (while the confirm dialog is open).
 */
export function useQuotes(request: QuoteRequest | null, paused: boolean) {
  const [results, setResults] = useState<Results>({});
  const [round, setRound] = useState({ id: 0, startedAt: 0 });
  const [log, setLog] = useState<LogEntry[]>([]);
  const logId = useRef(0);
  const requestRef = useRef(request);
  requestRef.current = request;

  const pushLog = useCallback((tone: LogEntry['tone'], text: string) => {
    setLog((prev) => [{ id: ++logId.current, at: Date.now(), tone, text }, ...prev].slice(0, 60));
  }, []);

  const sessionRef = useRef<QuoteSession | null>(null);
  if (!sessionRef.current) {
    const onEvent = (event: SessionEvent) => {
      switch (event.type) {
        case 'round': {
          const { request: r } = event;
          setRound({ id: event.round, startedAt: Date.now() });
          setResults({});
          if (event.aborted.length) pushLog('info', `Aborted ${event.aborted.length} in-flight: ${event.aborted.map(name).join(', ')}`);
          pushLog('muted', `Round #${event.round} · ${amountWithSymbol(r.amountIn, r.from)} → ${r.to} · ${PROVIDERS.length} providers`);
          return;
        }
        case 'stale':
          pushLog(
            'warn',
            `Dropped stale ${name(event.provider)} quote from round #${event.round} (now #${event.current}), arrived after ${seconds(event.latencyMs)}`,
          );
          return;
        case 'result': {
          const { result, provider } = event;
          setResults((prev) => ({ ...prev, [provider]: result }));
          if (result.status === 'ok') pushLog('muted', `${name(provider)} answered in ${seconds(result.latencyMs)}`);
          if (result.status === 'timeout') pushLog('error', `${name(provider)}: no answer in ${seconds(result.afterMs)}, marked unavailable`);
          if (result.status === 'error') pushLog('error', `${name(provider)}: ${result.message}`);
          return;
        }
      }
    };
    sessionRef.current = new QuoteSession(PROVIDERS, onEvent);
  }
  const session = sessionRef.current;

  const refresh = useCallback(() => {
    if (requestRef.current) session.request(requestRef.current);
  }, [session]);

  const key = request ? `${request.from}:${request.to}:${request.amountIn}` : '';
  useEffect(() => {
    const aborted = session.cancel();
    if (aborted.length) pushLog('info', `Input changed. Aborted ${aborted.length} in-flight: ${aborted.map(name).join(', ')}`);
    setResults({});
    if (!key) {
      setRound({ id: 0, startedAt: 0 });
      return;
    }
    const timer = setTimeout(refresh, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key, session, refresh, pushLog]);

  useEffect(() => {
    if (paused || !round.startedAt) return;
    const remaining = Math.max(0, round.startedAt + QUOTE_REFRESH_MS - Date.now());
    const timer = setTimeout(refresh, remaining);
    return () => clearTimeout(timer);
  }, [paused, round.startedAt, refresh]);

  useEffect(() => () => void session.cancel(), [session]);

  return { results, round, log, refresh, pushLog };
}
