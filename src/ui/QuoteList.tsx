import { useEffect, useState } from 'react';
import type { AssetId } from '../domain/assets';
import type { ProviderId, Quote } from '../domain/quote';
import { rankQuotes } from '../domain/ranking';
import type { ProviderResult } from '../engine/quoteSession';
import { PROVIDER_BY_ID, PROVIDERS } from '../providers/registry';
import { AssetIcon, ProviderAvatar } from './Avatars';
import { amountWithSymbol, eta, percentDiff, quoteAmount, usd } from './format';
import { Bolt, Clock, Crown, Refresh } from './icons';
import { QUOTE_REFRESH_MS, type Results } from './useQuotes';

interface Props {
  results: Results;
  roundStartedAt: number;
  paused: boolean;
  to: AssetId;
  hasRequest: boolean;
  selected: ProviderId | null;
  onSelect(provider: ProviderId): void;
  onRefresh(): void;
}

export function QuoteList({ results, roundStartedAt, paused, to, hasRequest, selected, onSelect, onRefresh }: Props) {
  const entries = PROVIDERS.map((p) => [p.info.id, results[p.info.id]] as const);
  const okQuotes = entries.flatMap(([, r]) => (r?.status === 'ok' ? [r.quote] : []));
  const { quotes, best, fastest } = rankQuotes(okQuotes);
  const bestOut = quotes[0]?.amountOut ?? 0n;
  const loading = entries.filter(([, r]) => !r || r.status === 'loading').map(([id]) => id);
  const other = entries.filter(([, r]) => r && r.status !== 'ok' && r.status !== 'loading' && r.status !== 'unsupported');
  const unsupported = entries.filter(([, r]) => r?.status === 'unsupported').length;

  return (
    <section className="card quotes" aria-label="Quotes">
      <header className="card-head quotes-head">
        <div>
          <h2 className="title">Quotes</h2>
          <p className="small muted" data-testid="quote-summary">
            {!hasRequest
              ? 'Enter an amount to compare providers'
              : `${quotes.length} of ${PROVIDERS.length - unsupported} quoted · ranked by net received after fees`}
          </p>
        </div>
        {hasRequest && roundStartedAt > 0 && <Countdown startedAt={roundStartedAt} paused={paused} onRefresh={onRefresh} />}
      </header>

      {!hasRequest ? (
        <div className="empty">
          <div className="empty-stack" aria-hidden="true">
            {PROVIDERS.slice(0, 5).map((p) => (
              <ProviderAvatar key={p.info.id} provider={p.info.id} size={30} />
            ))}
          </div>
          <p className="muted small">Quotes from nine providers appear here as they answer.</p>
        </div>
      ) : (
        <ol className="quote-rows">
          {quotes.map((q) => (
            <QuoteRow
              key={q.provider}
              quote={q}
              selected={selected === q.provider}
              best={best === q.provider}
              fastest={fastest === q.provider}
              diff={q.provider === best ? '' : percentDiff(q.amountOut, bestOut)}
              onSelect={() => onSelect(q.provider)}
            />
          ))}
          {loading.map((id) => (
            <li key={id} className="quote-row quote-row-loading" aria-busy="true">
              <ProviderAvatar provider={id} size={36} />
              <div className="quote-main">
                <span className="provider-name">{PROVIDER_BY_ID[id].info.name}</span>
                <span className="skeleton skeleton-line" />
              </div>
              <div className="quote-amount">
                <span className="skeleton skeleton-num" />
                <span className="skeleton skeleton-line short" />
              </div>
            </li>
          ))}
          {other.map(([id, r]) => (
            <UnavailableRow key={id} provider={id} result={r!} to={to} />
          ))}
          {unsupported > 0 && (
            <li className="quote-foot tiny muted">
              {unsupported} provider{unsupported > 1 ? 's' : ''} {unsupported > 1 ? "don't" : "doesn't"} list this pair
            </li>
          )}
        </ol>
      )}
    </section>
  );
}

function QuoteRow(props: { quote: Quote; selected: boolean; best: boolean; fastest: boolean; diff: string; onSelect(): void }) {
  const { quote: q, selected, best, fastest, diff } = props;
  const info = PROVIDER_BY_ID[q.provider].info;
  const twoHop = q.route.length > 2;
  return (
    <li className="row-enter">
      <button
        type="button"
        className={`quote-row ${selected ? 'is-selected' : ''}`}
        onClick={props.onSelect}
        aria-pressed={selected}
        data-testid={`quote-${q.provider}`}
      >
        <ProviderAvatar provider={q.provider} size={36} />
        <div className="quote-main">
          <span className="provider-line">
            <span className="provider-name">{info.name}</span>
            {best && (
              <span className="badge badge-best">
                <Crown size={12} /> Best rate
              </span>
            )}
            {fastest && (
              <span className="badge badge-fast">
                <Bolt size={12} /> Fastest
              </span>
            )}
          </span>
          <span className="quote-meta tiny muted">
            {twoHop && (
              <span className="hop-chip">
                {q.route.map((a, i) => (
                  <span key={`${a}${i}`} className="hop">
                    {i > 0 && '→'}
                    <AssetIcon asset={a} size={12} />
                    {a}
                  </span>
                ))}
              </span>
            )}
            <span>{q.rateType === 'fixed' ? 'Fixed rate' : 'Floating'}</span>
            <span className="dot" />
            <span>{eta(q.etaSeconds)}</span>
            <span className="dot" />
            <span>{info.settlement === 'router' ? 'On-chain router' : 'Deposit'}</span>
          </span>
        </div>
        <div className="quote-amount">
          <span className="num amount-strong">
            {quoteAmount(q.amountOut, q.to)} <span className="unit">{q.to}</span>
          </span>
          <span className="tiny muted num">
            {usd(q.amountOut, q.to)}
            {diff && <span className="diff"> {diff}</span>}
          </span>
        </div>
        <span className="radio" aria-hidden="true" />
      </button>
    </li>
  );
}

function UnavailableRow({ provider, result, to }: { provider: ProviderId; result: ProviderResult; to: AssetId }) {
  const info = PROVIDER_BY_ID[provider].info;
  let reason: string;
  let detail = '';
  switch (result.status) {
    case 'timeout':
      reason = 'Unavailable';
      detail = `No answer in ${result.afterMs / 1000} s`;
      break;
    case 'out-of-range': {
      const { amountIn, limits, from } = result.quote;
      reason = amountIn < limits.min ? 'Below minimum' : 'Above maximum';
      detail = amountIn < limits.min ? `Min ${amountWithSymbol(limits.min, from)}` : `Max ${amountWithSymbol(limits.max, from)}`;
      break;
    }
    case 'error':
      reason = 'Error';
      detail = result.message;
      break;
    default:
      return null;
  }
  return (
    <li className="quote-row quote-row-off row-enter" data-testid={`unavailable-${provider}`}>
      <ProviderAvatar provider={provider} size={36} />
      <div className="quote-main">
        <span className="provider-name">{info.name}</span>
        <span className="quote-meta tiny muted">
          {result.status === 'timeout' && <Clock size={12} />}
          {detail}
        </span>
      </div>
      <span className="status-chip" title={`${info.name} returned no usable ${to} quote`}>
        {reason}
      </span>
    </li>
  );
}

function Countdown({ startedAt, paused, onRefresh }: { startedAt: number; paused: boolean; onRefresh(): void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const remaining = Math.max(0, startedAt + QUOTE_REFRESH_MS - now);
  const fraction = remaining / QUOTE_REFRESH_MS;
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <div className="countdown">
      <div className="countdown-ring" role="timer" aria-label={`Quotes refresh in ${Math.ceil(remaining / 1000)} seconds`}>
        <svg width="24" height="24" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r={r} className="ring-track" />
          <circle cx="12" cy="12" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} />
        </svg>
      </div>
      <span className="small num countdown-text" data-testid="countdown">
        {paused ? 'Paused' : `${Math.ceil(remaining / 1000)}s`}
      </span>
      <button type="button" className="icon-btn" onClick={onRefresh} aria-label="Refresh quotes" title="Refresh quotes">
        <Refresh size={16} />
      </button>
    </div>
  );
}
