import { useEffect, useState, type ReactNode } from 'react';
import { ASSETS, type AssetId } from '../domain/assets';
import type { ProviderId, Quote } from '../domain/quote';
import { PROVIDER_BY_ID, PROVIDERS } from '../providers/registry';
import { ProviderAvatar } from './Avatars';
import { amountWithSymbol, eta } from './format';
import { Code } from './icons';
import type { LogEntry, Results } from './useQuotes';

interface Props {
  results: Results;
  selected: ProviderId | null;
  log: LogEntry[];
}

export function Inspector({ results, selected, log }: Props) {
  const [tab, setTab] = useState<ProviderId>(selected ?? 'kestrel');
  useEffect(() => {
    if (selected) setTab(selected);
  }, [selected]);
  const info = PROVIDER_BY_ID[tab].info;
  const result = results[tab];

  return (
    <section className="card inspector" aria-label="Adapter inspector" data-testid="inspector">
      <header className="card-head inspector-head">
        <div>
          <h2 className="title">
            <Code size={18} /> Adapter inspector
          </h2>
          <p className="small muted">Each provider answers in its own shape. Its adapter returns the same Quote type.</p>
        </div>
      </header>

      <div className="tabs" role="tablist">
        {PROVIDERS.map((p) => {
          const r = results[p.info.id];
          const status = !r ? 'idle' : r.status;
          return (
            <button
              key={p.info.id}
              type="button"
              role="tab"
              aria-selected={tab === p.info.id}
              className={`tab ${tab === p.info.id ? 'is-active' : ''}`}
              onClick={() => setTab(p.info.id)}
            >
              <ProviderAvatar provider={p.info.id} size={20} />
              {p.info.name}
              <span className={`status-dot s-${status}`} title={status} />
            </button>
          );
        })}
      </div>

      <div className="quirks">
        {info.quirks.map((q) => (
          <span key={q} className="quirk">
            {q}
          </span>
        ))}
      </div>

      <div className="panes">
        <div className="pane">
          <div className="pane-head">
            <span>Raw response</span>
            <span className="tiny muted mono">{info.name.toLowerCase()} API</span>
          </div>
          <div className="pane-body">
            {!result || result.status === 'loading' ? (
              <PaneSkeleton />
            ) : result.status === 'ok' || result.status === 'out-of-range' ? (
              <JsonView value={result.raw.length === 1 ? result.raw[0] : result.raw} />
            ) : (
              <p className="pane-empty">
                {result.status === 'timeout'
                  ? `No response. Aborted after ${result.afterMs / 1000} s.`
                  : result.status === 'unsupported'
                    ? `${info.name} does not list this pair, directly or through USDT.`
                    : result.message}
              </p>
            )}
          </div>
        </div>
        <div className="pane pane-normalized">
          <div className="pane-head">
            <span>Normalized Quote</span>
            <span className="tiny muted mono">src/domain/quote.ts</span>
          </div>
          <div className="pane-body">
            {result?.status === 'ok' || result?.status === 'out-of-range' ? (
              <JsonView value={result.quote} annotate={annotateQuote(result.quote)} />
            ) : !result || result.status === 'loading' ? (
              <PaneSkeleton />
            ) : (
              <p className="pane-empty">No quote. Shown as unavailable in the list.</p>
            )}
          </div>
        </div>
      </div>

      <div className="log">
        <div className="pane-head">
          <span>Request log</span>
          <span className="tiny muted">aborts, timeouts, stale drops, pre-send checks</span>
        </div>
        <ol className="log-body" data-testid="log">
          {log.length === 0 && <li className="log-empty muted">Waiting for the first request.</li>}
          {log.map((e) => (
            <li key={e.id} className={`log-line log-${e.tone}`}>
              <span className="log-time mono">{timeOf(e.at)}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function timeOf(at: number): string {
  const d = new Date(at);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

function PaneSkeleton() {
  return (
    <div className="pane-skeleton" aria-busy="true">
      {[70, 45, 60, 38, 52, 66, 40].map((w, i) => (
        <span key={i} className="skeleton skeleton-line" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

type Annotate = (path: string, value: unknown) => string | null;

function annotateQuote(q: Quote): Annotate {
  const amountNote = (asset: AssetId, v: unknown) => (typeof v === 'bigint' ? amountWithSymbol(v, asset, ASSETS[asset].decimals) : null);
  return (path, v) => {
    if (path === '.amountIn' || path === '.limits.min' || path === '.limits.max') return amountNote(q.from, v);
    if (path === '.amountOut') return `${amountNote(q.to, v)} net`;
    const fee = /^\.fees\.(\d+)\.amount$/.exec(path);
    if (fee) return amountNote(q.fees[Number(fee[1])]!.asset, v);
    if (path === '.expiresAt' && typeof v === 'number') return new Date(v).toISOString();
    if (path === '.etaSeconds' && typeof v === 'number') return eta(v);
    return null;
  };
}

/** Small JSON renderer that shows bigint values as `123n` and can annotate fields. */
export function JsonView({ value, annotate }: { value: unknown; annotate?: Annotate }) {
  const out: ReactNode[] = [];
  render(value, '', 0, null, true, annotate, out);
  return <pre className="json">{out}</pre>;
}

function render(value: unknown, path: string, depth: number, key: string | null, last: boolean, annotate: Annotate | undefined, out: ReactNode[]) {
  const pad = '  '.repeat(depth);
  const keyNode = key !== null ? (
    <>
      <span className="j-key">"{key}"</span>
      <span className="j-punct">: </span>
    </>
  ) : null;
  const comma = last ? '' : ',';
  const n = out.length;

  if (value !== null && typeof value === 'object') {
    const isArray = Array.isArray(value);
    const entries = isArray ? (value as unknown[]).map((v, i) => [String(i), v] as const) : Object.entries(value);
    const [open, close] = isArray ? ['[', ']'] : ['{', '}'];
    const inline = entries.every(([, v]) => v === null || typeof v !== 'object') && entries.length <= 4 && isArray;
    if (entries.length === 0 || inline) {
      const items = entries.map(([, v], i) => (
        <span key={i}>
          {i > 0 && <span className="j-punct">, </span>}
          {primitive(v)}
        </span>
      ));
      out.push(
        <span key={n} className="j-line">
          {pad}
          {keyNode}
          <span className="j-punct">{open}</span>
          {items}
          <span className="j-punct">{close + comma}</span>
          {'\n'}
        </span>,
      );
      return;
    }
    out.push(
      <span key={n} className="j-line">
        {pad}
        {keyNode}
        <span className="j-punct">{open}</span>
        {'\n'}
      </span>,
    );
    entries.forEach(([k, v], i) => render(v, `${path}.${k}`, depth + 1, isArray ? null : k, i === entries.length - 1, annotate, out));
    out.push(
      <span key={out.length} className="j-line">
        {pad}
        <span className="j-punct">{close + comma}</span>
        {'\n'}
      </span>,
    );
    return;
  }

  const note = annotate?.(path, value);
  out.push(
    <span key={n} className="j-line">
      {pad}
      {keyNode}
      {primitive(value)}
      <span className="j-punct">{comma}</span>
      {note && <span className="j-comment">{`  // ${note}`}</span>}
      {'\n'}
    </span>,
  );
}

function primitive(value: unknown): ReactNode {
  switch (typeof value) {
    case 'string':
      return <span className="j-str">"{value}"</span>;
    case 'number':
      return <span className="j-num">{value}</span>;
    case 'bigint':
      return <span className="j-big">{`${value}n`}</span>;
    case 'boolean':
      return <span className="j-bool">{String(value)}</span>;
    default:
      return <span className="j-null">null</span>;
  }
}
