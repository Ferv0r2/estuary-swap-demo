import type { ProviderId, Quote } from './quote';

export interface Ranked {
  quotes: Quote[];
  best: ProviderId | null;
  fastest: ProviderId | null;
}

/** Highest net received first. Fastest is the shortest ETA, ties broken by net received. */
export function rankQuotes(quotes: readonly Quote[]): Ranked {
  const byNet = [...quotes].sort((a, b) => (b.amountOut > a.amountOut ? 1 : b.amountOut < a.amountOut ? -1 : 0));
  const fastest = [...byNet].sort((a, b) => a.etaSeconds - b.etaSeconds)[0];
  return { quotes: byNet, best: byNet[0]?.provider ?? null, fastest: fastest?.provider ?? null };
}
