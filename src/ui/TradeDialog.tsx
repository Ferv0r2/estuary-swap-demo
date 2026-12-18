import { useEffect, useState, type ReactNode } from 'react';
import { ASSETS, CHAINS } from '../domain/assets';
import type { Change } from '../domain/confirm';
import type { Quote } from '../domain/quote';
import type { Violation } from '../domain/validation';
import { PROVIDER_BY_ID } from '../providers/registry';
import { AssetIcon, ProviderAvatar } from './Avatars';
import { amount, amountWithSymbol, eta, percentDiff, quoteAmount, rateLine, shortAddress, usd } from './format';
import { FundsNotice } from './FundsNotice';
import { Alert, ArrowRight, Check, Close, ShieldX, Unlock } from './icons';
import { TRACK_STAGES, type Flow } from './useTradeFlow';

interface Props {
  flow: Flow;
  alternatives: Quote[];
  onAccept(): void;
  onApprove(): void;
  onConfirm(): void;
  onChoose(quote: Quote): void;
  onClose(): void;
  /** Re-quote the same provider and re-run the checks. */
  onRequote(quote: Quote): void;
}

const providerName = (q: Quote) => PROVIDER_BY_ID[q.provider].info.name;

export function TradeDialog(props: Props) {
  const { flow, onClose } = props;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="overlay fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog pop-in" role="dialog" aria-modal="true" aria-labelledby="dialog-title" data-testid="trade-dialog">
        <header className="dialog-head">
          <Stepper flow={flow} />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Close size={18} />
          </button>
        </header>
        <Body {...props} />
      </div>
    </div>
  );
}

function Stepper({ flow }: { flow: Flow }) {
  const needsApproval =
    (flow.step === 'review' && (flow.plan.steps.includes('approve') || flow.approvedTx !== null)) || flow.step === 'approving';
  const steps = needsApproval ? ['Review', 'Approve', 'Confirm', 'Track'] : ['Review', 'Confirm', 'Track'];
  const active = (() => {
    switch (flow.step) {
      case 'checking':
        return 0;
      case 'review':
        if (needsApproval) return flow.approvedTx ? 2 : flow.accepted ? 1 : 0;
        return flow.accepted ? 1 : 0;
      case 'approving':
        return 1;
      case 'submitting':
      case 'blocked':
      case 'failed':
        return steps.length - 2;
      case 'tracking':
        return steps.length - 1;
    }
  })();
  return (
    <ol className="stepper" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className={i < active ? 'done' : i === active ? 'active' : ''}>
          <span className="step-dot">{i < active ? <Check size={11} strokeWidth={2.6} /> : i + 1}</span>
          <span className="step-label">{s}</span>
        </li>
      ))}
    </ol>
  );
}

function Body(props: Props) {
  const { flow } = props;
  switch (flow.step) {
    case 'checking':
      return <Checking quote={flow.quote} requoting={flow.requoting} />;
    case 'review':
    case 'approving':
      return <Review {...props} />;
    case 'submitting':
      return (
        <div className="dialog-body">
          <TradeSummary quote={flow.quote} />
          <ProgressList
            items={[
              { label: `Creating trade with ${providerName(flow.quote)}`, state: flow.stage === 'creating' ? 'active' : 'done' },
              {
                label: 'Checking deposit network, memo and limits',
                state: flow.stage === 'validating' ? 'active' : flow.stage === 'sending' ? 'done' : 'todo',
              },
              {
                label: `Sending exactly ${amountWithSymbol(flow.plan.sendAmount, flow.quote.from)}`,
                state: flow.stage === 'sending' ? 'active' : 'todo',
              },
            ]}
          />
        </div>
      );
    case 'blocked':
      return <Blocked {...props} flow={flow} />;
    case 'tracking':
      return <Tracker flow={flow} onClose={props.onClose} />;
    case 'failed':
      return (
        <div className="dialog-body">
          <div className="notice notice-error">
            <Alert size={16} className="notice-icon" />
            <div className="notice-body">
              <p className="notice-title">{providerName(flow.quote)} could not create the trade</p>
              <p className="muted">{flow.message}. Nothing was sent.</p>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-block" onClick={props.onClose}>
            Back to quotes
          </button>
        </div>
      );
  }
}

function TradeSummary({ quote }: { quote: Quote }) {
  return (
    <div className="summary">
      <div className="summary-side">
        <span className="tiny muted">You pay</span>
        <span className="summary-amount num">
          <AssetIcon asset={quote.from} size={22} /> {amount(quote.amountIn, quote.from, 8)} <span className="unit">{quote.from}</span>
        </span>
        <span className="tiny muted num">{usd(quote.amountIn, quote.from)}</span>
      </div>
      <ArrowRight size={18} className="summary-arrow" />
      <div className="summary-side">
        <span className="tiny muted">You receive</span>
        <span className="summary-amount num">
          <AssetIcon asset={quote.to} size={22} /> {quoteAmount(quote.amountOut, quote.to)} <span className="unit">{quote.to}</span>
        </span>
        <span className="tiny muted num">
          {usd(quote.amountOut, quote.to)} · via {providerName(quote)}
        </span>
      </div>
    </div>
  );
}

function Checking({ quote, requoting }: { quote: Quote; requoting: boolean }) {
  const token = ASSETS[quote.from].standard === 'erc20' && quote.settlement.kind === 'router';
  return (
    <div className="dialog-body">
      <h2 id="dialog-title" className="dialog-title">
        Re-checking before you sign
      </h2>
      <TradeSummary quote={quote} />
      <ProgressList
        items={[
          { label: `Fresh quote from ${providerName(quote)}`, state: requoting ? 'active' : 'done' },
          { label: `${quote.from} balance`, state: requoting ? 'todo' : 'active' },
          ...(token ? [{ label: `${quote.from} allowance for ${providerName(quote)} router`, state: requoting ? ('todo' as const) : ('active' as const) }] : []),
          { label: `Network fee in ${ASSETS[quote.from].feeAsset}`, state: requoting ? 'todo' : 'active' },
        ]}
      />
    </div>
  );
}

function useNow(interval = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

function Review(props: Props) {
  const flow = props.flow as Extract<Flow, { step: 'review' | 'approving' }>;
  const { quote, plan, changes } = flow;
  const now = useNow();
  const left = Math.max(0, Math.ceil((quote.expiresAt - now) / 1000));
  const expired = left === 0;
  const approving = flow.step === 'approving';
  const review = flow.step === 'review' ? flow : null;
  const needsAccept = review !== null && !review.accepted;
  const needsApprove = plan.steps.includes('approve');
  const fee = plan.networkFee;
  const asset = ASSETS[quote.from];

  return (
    <div className="dialog-body">
      <h2 id="dialog-title" className="dialog-title">
        {changes.length && needsAccept ? 'Terms changed since you looked' : 'Review swap'}
      </h2>
      <TradeSummary quote={quote} />

      {changes.length > 0 && <ChangeList changes={changes} accepted={!needsAccept} />}

      <dl className="details details-boxed">
        <div>
          <dt>Provider</dt>
          <dd className="provider-inline">
            <ProviderAvatar provider={quote.provider} size={18} /> {providerName(quote)}
            <span className="muted"> · {quote.rateType === 'fixed' ? 'Fixed rate' : 'Floating rate'}</span>
          </dd>
        </div>
        <div>
          <dt>Rate</dt>
          <dd className="num">{rateLine(quote)}</dd>
        </div>
        {quote.route.length > 2 && (
          <div>
            <dt>Route</dt>
            <dd>{quote.route.join(' → ')}</dd>
          </div>
        )}
        <div>
          <dt>Provider fees</dt>
          <dd className="num">{quote.fees.map((f) => amountWithSymbol(f.amount, f.asset, 8)).join(' + ')}</dd>
        </div>
        <div>
          <dt>Network fee</dt>
          <dd className="num">
            {amountWithSymbol(fee.amount, fee.asset, 6)}
            <span className="muted"> · {usd(fee.amount, fee.asset)}</span>
            {needsApprove && <span className="muted"> · incl. approval</span>}
          </dd>
        </div>
        <div>
          <dt>Sends from</dt>
          <dd>
            {CHAINS[asset.chain].name}
            {quote.settlement.kind === 'router' ? ` · router ${shortAddress(quote.settlement.spender)}` : ' · to provider deposit address'}
          </dd>
        </div>
        <div>
          <dt>Arrives</dt>
          <dd>{eta(quote.etaSeconds)}</dd>
        </div>
        <div>
          <dt>Quote</dt>
          <dd className={`num ${left <= 10 ? 'text-warn' : ''}`}>{expired ? 'Expired' : `Valid for ${left}s`}</dd>
        </div>
      </dl>

      {plan.funds && <FundsNotice problem={plan.funds} />}

      {review?.approvedTx && (
        <p className="tiny muted approved-line">
          <Check size={12} /> Approved · tx <span className="mono">{shortAddress(review.approvedTx)}</span>
        </p>
      )}

      <div className="dialog-actions">
        {expired ? (
          <button type="button" className="btn btn-primary btn-block" onClick={() => props.onRequote(quote)} data-testid="requote">
            Quote expired · Get a fresh quote
          </button>
        ) : needsAccept ? (
          <button type="button" className="btn btn-warn btn-block" onClick={props.onAccept} data-testid="accept-changes">
            Accept new terms
          </button>
        ) : needsApprove ? (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={props.onApprove}
            disabled={approving || !!plan.funds}
            data-testid="approve"
          >
            {approving ? (
              <>
                <span className="spinner" /> Approving {quote.from}…
              </>
            ) : (
              <>
                <Unlock size={16} /> Approve {amountWithSymbol(quote.amountIn, quote.from)}
              </>
            )}
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-block" onClick={props.onConfirm} disabled={!!plan.funds} data-testid="confirm">
            Confirm swap · {amountWithSymbol(plan.sendAmount, quote.from, 8)}
          </button>
        )}
        {needsApprove && !needsAccept && !expired && (
          <p className="tiny muted center">
            {providerName(quote)} uses a router contract. It needs permission to move this {quote.from} first.
          </p>
        )}
      </div>
    </div>
  );
}

const CHANGE_LABEL: Record<Change['field'], string> = {
  balance: 'Balance',
  feeBalance: 'Fee balance',
  allowance: 'Allowance',
  networkFee: 'Network fee',
};

function ChangeList({ changes, accepted }: { changes: Change[]; accepted: boolean }) {
  return (
    <div className={`changes ${accepted ? 'is-accepted' : ''}`} data-testid="changes">
      <p className="changes-title">
        <Alert size={14} /> {accepted ? 'Accepted updated values' : 'Updated on re-check'}
      </p>
      <table>
        <tbody>
          {changes.map((c) => (
            <tr key={c.field}>
              <th>{CHANGE_LABEL[c.field]}</th>
              <td className="num old">{amountWithSymbol(c.before, c.asset, 6)}</td>
              <td className="arrow">→</td>
              <td className="num new">{amountWithSymbol(c.after, c.asset, 6)}</td>
              <td className="num delta">{percentDiff(c.after, c.before)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FOREIGN_NETWORKS: Record<string, string> = { bsc: 'BNB Smart Chain (BSC)', polygon: 'Polygon', tron: 'Tron (TRC-20)' };
const networkLabel = (reported: string) => FOREIGN_NETWORKS[reported.toLowerCase()] ?? reported.toUpperCase();

function violationCopy(v: Violation, quote: Quote): { title: string; body: ReactNode; rows: [string, ReactNode][] } {
  const name = providerName(quote);
  switch (v.kind) {
    case 'wrong-network':
      return {
        title: 'Deposit address is on the wrong network',
        body: (
          <>
            {name} returned a deposit address on <strong>{networkLabel(v.reported)}</strong>. You are sending {v.asset} on{' '}
            {CHAINS[v.expected].name}. Funds sent there would not arrive.
          </>
        ),
        rows: [
          ['Expected network', CHAINS[v.expected].name],
          ['Provider returned', networkLabel(v.reported)],
          ['Address', <span className="mono">{shortAddress(v.address)}</span>],
        ],
      };
    case 'missing-memo':
      return {
        title: `Deposit is missing its ${v.memoLabel.toLowerCase()}`,
        body: (
          <>
            {v.asset} deposits to {name} are credited by {v.memoLabel.toLowerCase()}. Without one, the provider cannot match the deposit to
            this trade.
          </>
        ),
        rows: [
          ['Asset', v.asset],
          ['Required', v.memoLabel],
          ['Provider returned', 'None'],
        ],
      };
    case 'amount-out-of-limits':
      return {
        title: `Amount is outside ${name}'s own limits`,
        body: <>{name} created this trade for an amount its own limits reject. It would likely be refunded minus fees, or stuck.</>,
        rows: [
          ['Trade amount', amountWithSymbol(v.amount, v.asset)],
          ['Provider minimum', amountWithSymbol(v.min, v.asset)],
          ['Provider maximum', amountWithSymbol(v.max, v.asset)],
        ],
      };
    case 'amount-mismatch':
      return {
        title: 'Provider asked for a different amount',
        body: <>The trade asks for a different amount than you confirmed.</>,
        rows: [
          ['You confirmed', amountWithSymbol(v.confirmed, v.asset, 8)],
          ['Provider asked', amountWithSymbol(v.requested, v.asset, 8)],
        ],
      };
  }
}

function Blocked(props: Props & { flow: Extract<Flow, { step: 'blocked' }> }) {
  const { flow, alternatives } = props;
  const copy = violationCopy(flow.violation, flow.quote);
  const others = alternatives.filter((q) => q.provider !== flow.quote.provider).slice(0, 3);
  const best = others[0]?.amountOut ?? 0n;
  return (
    <div className="dialog-body" data-testid="blocked">
      <div className="blocked-head">
        <span className="blocked-icon">
          <ShieldX size={22} />
        </span>
        <div>
          <p className="eyebrow">Blocked before sending</p>
          <h2 id="dialog-title" className="dialog-title">
            {copy.title}
          </h2>
        </div>
      </div>
      <p className="muted">{copy.body}</p>
      <dl className="details details-boxed details-danger">
        {copy.rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="safe-line small">
        <Check size={14} /> Nothing was sent. Your {flow.quote.from} has not moved.
      </p>

      <div className="alternatives">
        <p className="label">Choose another provider</p>
        {others.length === 0 && <p className="small muted">No other quotes right now. Go back and refresh.</p>}
        {others.map((q) => (
          <button key={q.provider} type="button" className="alt-row" onClick={() => props.onChoose(q)} data-testid={`alt-${q.provider}`}>
            <ProviderAvatar provider={q.provider} size={28} />
            <span className="alt-name">
              {providerName(q)}
              <span className="tiny muted">
                {eta(q.etaSeconds)} · {q.rateType === 'fixed' ? 'Fixed' : 'Floating'}
              </span>
            </span>
            <span className="alt-amount num">
              {quoteAmount(q.amountOut, q.to)} {q.to}
              <span className="tiny muted">{q.amountOut === best ? 'Best remaining' : percentDiff(q.amountOut, best)}</span>
            </span>
            <ArrowRight size={16} className="muted" />
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost btn-block" onClick={props.onClose}>
        Back to quotes
      </button>
    </div>
  );
}

function Tracker({ flow, onClose }: { flow: Extract<Flow, { step: 'tracking' }>; onClose(): void }) {
  const { quote, trade } = flow;
  const done = flow.stage === TRACK_STAGES.length - 1;
  const detail = [
    <>
      Sent <span className="num">{amountWithSymbol(flow.sent, quote.from, 8)}</span> · tx <span className="mono">{shortAddress(flow.depositTx)}</span>
    </>,
    <>
      {providerName(quote)} converting {quote.route.join(' → ')}
    </>,
    <>
      Payout tx <span className="mono">{shortAddress(flow.payoutTx)}</span>
    </>,
    <>
      Received <span className="num">{amountWithSymbol(quote.amountOut, quote.to, 8)}</span>
    </>,
  ];
  return (
    <div className="dialog-body" data-testid="tracker">
      <h2 id="dialog-title" className="dialog-title">
        {done ? 'Swap complete' : 'Swap in progress'}
      </h2>
      <TradeSummary quote={quote} />
      <ol className="timeline">
        {TRACK_STAGES.map((label, i) => {
          const state = i < flow.stage || done ? 'done' : i === flow.stage ? 'active' : 'todo';
          const at = flow.stageTimes[i];
          return (
            <li key={label} className={`tl-${state}`}>
              <span className="tl-dot">{state === 'done' ? <Check size={12} strokeWidth={2.6} /> : state === 'active' ? <span className="spinner" /> : null}</span>
              <div className="tl-body">
                <span className="tl-label">
                  {label}
                  {at && <span className="tiny muted num"> {new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
                </span>
                {state !== 'todo' && <span className="tiny muted">{detail[i]}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="tiny muted">
        Trade <span className="mono">{trade.tradeId}</span> · deposit <span className="mono">{shortAddress(trade.depositAddress)}</span> on{' '}
        {trade.depositNetwork}
      </p>
      <button type="button" className={`btn btn-block ${done ? 'btn-primary' : 'btn-secondary'}`} onClick={onClose}>
        {done ? 'Done' : 'Close'}
      </button>
    </div>
  );
}

function ProgressList({ items }: { items: { label: string; state: 'todo' | 'active' | 'done' }[] }) {
  return (
    <ul className="progress-list">
      {items.map((it) => (
        <li key={it.label} className={`pl-${it.state}`}>
          <span className="pl-icon">{it.state === 'done' ? <Check size={14} /> : it.state === 'active' ? <span className="spinner" /> : null}</span>
          {it.label}
        </li>
      ))}
    </ul>
  );
}
