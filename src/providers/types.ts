import { ASSETS, hasDirectMarket, type AssetId } from '../domain/assets';
import type { ProviderId, Quote, QuoteRequest, Trade } from '../domain/quote';

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  /** Two letters for the avatar. */
  monogram: string;
  /** Avatar hue, 0–360. */
  hue: number;
  settlement: 'deposit' | 'router';
  /** Assets the provider lists. Router providers only accept Ethereum-chain inputs. */
  assets: readonly AssetId[];
  /** How this provider's raw API differs from the normalized Quote. Shown in the inspector. */
  quirks: readonly string[];
}

/**
 * One adapter per provider: it knows the provider's raw request/response shapes
 * and turns them into the normalized Quote and Trade. Normalizers are pure.
 */
export interface Adapter<RawQuote, RawTrade> {
  info: ProviderInfo;
  normalizeQuote(raw: RawQuote, req: QuoteRequest, receivedAt: number): Quote;
  normalizeTrade(raw: RawTrade, quote: Quote): Trade;
}

/** The provider's HTTP API. In this demo it is a local mock with simulated latency. */
export interface ProviderApi<RawQuote, RawTrade> {
  quote(req: QuoteRequest, signal: AbortSignal): Promise<RawQuote>;
  createTrade(quote: Quote, signal: AbortSignal): Promise<RawTrade>;
}

/** An adapter wired to its API, with the raw types erased for the registry. */
export interface Provider {
  info: ProviderInfo;
  supports(from: AssetId, to: AssetId): boolean;
  quote(req: QuoteRequest, signal: AbortSignal): Promise<{ raw: unknown; quote: Quote }>;
  createTrade(quote: Quote, signal: AbortSignal): Promise<{ raw: unknown; trade: Trade }>;
}

export function connect<RQ, RT>(adapter: Adapter<RQ, RT>, api: ProviderApi<RQ, RT>): Provider {
  const { info } = adapter;
  return {
    info,
    supports: (from, to) =>
      hasDirectMarket(from, to) &&
      info.assets.includes(from) &&
      info.assets.includes(to) &&
      (info.settlement === 'deposit' || ASSETS[from].chain === 'ethereum'),
    async quote(req, signal) {
      const raw = await api.quote(req, signal);
      return { raw, quote: adapter.normalizeQuote(raw, req, Date.now()) };
    },
    async createTrade(quote, signal) {
      const raw = await api.createTrade(quote, signal);
      return { raw, trade: adapter.normalizeTrade(raw, quote) };
    },
  };
}
