import { HUB_ASSET } from '../domain/assets';
import type { Quote, QuoteRequest } from '../domain/quote';
import type { Provider } from '../providers/types';

export interface RoutedQuote {
  quote: Quote;
  /** One raw response per hop, for the inspector. */
  raw: unknown[];
}

/** Two quotes from the same provider, chained through the hub asset, as one Quote. */
export function composeRoute(first: Quote, second: Quote): Quote {
  return {
    provider: first.provider,
    quoteId: `${first.quoteId}+${second.quoteId}`,
    from: first.from,
    to: second.to,
    route: [first.from, first.to, second.to],
    amountIn: first.amountIn,
    amountOut: second.amountOut,
    fees: [...first.fees, ...second.fees],
    rateType: first.rateType === 'fixed' && second.rateType === 'fixed' ? 'fixed' : 'floating',
    limits: first.limits,
    expiresAt: Math.min(first.expiresAt, second.expiresAt),
    etaSeconds: first.etaSeconds + second.etaSeconds,
    settlement: first.settlement,
  };
}

/** Direct quote when the provider lists the pair; otherwise a two-hop route through the hub; otherwise null. */
export async function quoteRoute(provider: Provider, req: QuoteRequest, signal: AbortSignal): Promise<RoutedQuote | null> {
  if (provider.supports(req.from, req.to)) {
    const direct = await provider.quote(req, signal);
    return { quote: direct.quote, raw: [direct.raw] };
  }
  const canHop =
    req.from !== HUB_ASSET &&
    req.to !== HUB_ASSET &&
    provider.supports(req.from, HUB_ASSET) &&
    provider.supports(HUB_ASSET, req.to);
  if (!canHop) return null;

  const first = await provider.quote({ from: req.from, to: HUB_ASSET, amountIn: req.amountIn }, signal);
  const second = await provider.quote({ from: HUB_ASSET, to: req.to, amountIn: first.quote.amountOut }, signal);
  return { quote: composeRoute(first.quote, second.quote), raw: [first.raw, second.raw] };
}
