import { ASSETS, type AssetId } from '../domain/assets';
import type { ProviderId } from '../domain/quote';

/** Per-provider behavior of the mock market. Spreads are what make quotes differ. */
export interface ProviderProfile {
  spreadBps: number;
  latencyMs: number;
  minUsd: number;
  maxUsd: number;
}

export const PROFILES: Record<ProviderId, ProviderProfile> = {
  kestrel: { spreadBps: 30, latencyMs: 700, minUsd: 25, maxUsd: 150_000 },
  halcyon: { spreadBps: 70, latencyMs: 1150, minUsd: 50, maxUsd: 100_000 },
  orrery: { spreadBps: 20, latencyMs: 1500, minUsd: 20, maxUsd: 250_000 },
  bramble: { spreadBps: 55, latencyMs: 950, minUsd: 30, maxUsd: 80_000 },
  quillon: { spreadBps: 25, latencyMs: 1300, minUsd: 20, maxUsd: 50_000 },
  lanternfish: { spreadBps: 12, latencyMs: 800, minUsd: 40, maxUsd: 60_000 },
  tessel: { spreadBps: 25, latencyMs: 450, minUsd: 10, maxUsd: 500_000 },
  mosswell: { spreadBps: 35, latencyMs: 1850, minUsd: 50, maxUsd: 120_000 },
  pellucid: { spreadBps: 30, latencyMs: 1050, minUsd: 10, maxUsd: 500_000 },
};

const QUOTE_PERIOD_MS = 30_000;
const startedAt = Date.now();

/** The market moves every 30 s. Round 0 starts when the app loads, so runs are repeatable. */
export function marketRound(now = Date.now()): number {
  return Math.floor((now - startedAt) / QUOTE_PERIOD_MS);
}

function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Deterministic value in [0, 1) for a key. */
export function unit(key: string): number {
  return (hash(key) % 10_000) / 10_000;
}

export function rateFor(provider: ProviderId, from: AssetId, to: AssetId, round = marketRound()): number {
  const mid = ASSETS[from].usd / ASSETS[to].usd;
  const drift = 1 + 0.001 * Math.sin(round * 1.3 + unit(`${provider}${from}${to}`) * 6.28);
  return mid * (1 - PROFILES[provider].spreadBps / 10_000) * drift;
}

export function limitsFor(provider: ProviderId, asset: AssetId): { min: number; max: number } {
  const { minUsd, maxUsd } = PROFILES[provider];
  return { min: minUsd / ASSETS[asset].usd, max: maxUsd / ASSETS[asset].usd };
}

/** Latency with deterministic jitter between 0.8× and 1.2×. */
export function latencyFor(provider: ProviderId, seq: number): number {
  return Math.round(PROFILES[provider].latencyMs * (0.8 + 0.4 * unit(`${provider}#${seq}`)));
}

export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** Decimal string with at most `digits` fraction digits, trailing zeros trimmed. */
export function dec(x: number, digits: number): string {
  const s = x.toFixed(Math.min(digits, 14));
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}
