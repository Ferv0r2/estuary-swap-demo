import { useEffect, useRef, useState } from 'react';
import { ASSET_IDS, ASSETS, CHAINS, type AssetId } from '../domain/assets';
import type { SwapPlan } from '../domain/confirm';
import type { FundsProblem } from '../domain/funds';
import type { Quote } from '../domain/quote';
import { formatUnits } from '../domain/units';
import { PROVIDER_BY_ID } from '../providers/registry';
import { AssetIcon } from './Avatars';
import { amount, amountWithSymbol, eta, quoteAmount, rateLine, usd } from './format';
import { FundsNotice } from './FundsNotice';
import { ChevronDown, FlipVertical } from './icons';
import type { Balances } from '../mock-api/wallet';

interface Props {
  from: AssetId;
  to: AssetId;
  amountText: string;
  amountIn: bigint | null;
  balances: Balances;
  quote: Quote | null;
  plan: SwapPlan | null;
  funds: FundsProblem | null;
  quotesState: 'idle' | 'loading' | 'ready' | 'empty';
  maxSendable: bigint;
  onAmountChange(text: string): void;
  onAssetChange(side: 'from' | 'to', asset: AssetId): void;
  onFlip(): void;
  onReview(): void;
}

export function SwapCard(props: Props) {
  const { from, to, amountText, amountIn, balances, quote, plan, funds, quotesState } = props;
  const reviewLabel =
    !amountIn || amountIn === 0n
      ? 'Enter an amount'
      : funds
        ? funds.kind === 'fee-account-low'
          ? `Not enough ${funds.feeAsset} for fees`
          : `Insufficient ${from}`
        : quote
          ? 'Review swap'
          : quotesState === 'empty'
            ? 'No quotes for this amount'
            : 'Finding best route…';

  return (
    <section className="card swap-card" aria-label="Swap">
      <header className="card-head">
        <h1 className="title">Swap</h1>
        <span className="muted small">9 providers, one interface</span>
      </header>

      <div className={`field ${funds && funds.kind !== 'fee-account-low' ? 'field-error' : ''}`}>
        <div className="field-row">
          <label className="label" htmlFor="amount">
            You pay
          </label>
          <span className="small muted">
            Balance <span className="num">{amount(balances[from], from)}</span>
            <button className="link-btn" type="button" onClick={() => props.onAmountChange(formatUnits(props.maxSendable, ASSETS[from].decimals))}>
              Max
            </button>
          </span>
        </div>
        <div className="field-row">
          <input
            id="amount"
            className="amount-input num"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={amountText}
            onChange={(e) => props.onAmountChange(e.target.value.replace(/,/g, ''))}
          />
          <AssetSelect value={from} balances={balances} onChange={(a) => props.onAssetChange('from', a)} disabled={to} />
        </div>
        <div className="small muted num">{amountIn ? usd(amountIn, from) : '$0.00'}</div>
      </div>

      <div className="flip-wrap">
        <button className="flip" type="button" onClick={props.onFlip} aria-label="Swap direction">
          <FlipVertical size={16} />
        </button>
      </div>

      <div className="field field-quiet">
        <div className="field-row">
          <span className="label">You receive</span>
          <span className="small muted">
            Balance <span className="num">{amount(balances[to], to)}</span>
          </span>
        </div>
        <div className="field-row">
          <div className="amount-output num" data-testid="receive-amount">
            {quote ? (
              <span className="fade-in" key={quote.quoteId}>
                {quoteAmount(quote.amountOut, to)}
              </span>
            ) : quotesState === 'loading' ? (
              <span className="skeleton skeleton-amount" />
            ) : (
              <span className="placeholder">0</span>
            )}
          </div>
          <AssetSelect value={to} balances={balances} onChange={(a) => props.onAssetChange('to', a)} disabled={from} />
        </div>
        <div className="small muted num">
          {quote ? `${usd(quote.amountOut, to)} · via ${PROVIDER_BY_ID[quote.provider].info.name}` : ' '}
        </div>
      </div>

      {quote && plan && (
        <dl className="details">
          <div>
            <dt>Rate</dt>
            <dd className="num">
              {rateLine(quote)}
            </dd>
          </div>
          <div>
            <dt>Route</dt>
            <dd className="route">
              {quote.route.map((a, i) => (
                <span key={`${a}${i}`} className="route-hop">
                  {i > 0 && <span className="route-sep">→</span>}
                  <AssetIcon asset={a} size={16} />
                  {a}
                </span>
              ))}
            </dd>
          </div>
          <div>
            <dt>Network fee</dt>
            <dd className="num">
              {amountWithSymbol(plan.networkFee.amount, plan.networkFee.asset)}
              <span className="muted"> · {usd(plan.networkFee.amount, plan.networkFee.asset)}</span>
            </dd>
          </div>
          <div>
            <dt>Arrives</dt>
            <dd>{eta(quote.etaSeconds)}</dd>
          </div>
        </dl>
      )}

      {funds && <FundsNotice problem={funds} onUseAmount={(v) => props.onAmountChange(formatUnits(v, ASSETS[from].decimals))} />}

      <button className="btn btn-primary btn-block" type="button" disabled={!quote || !!funds} onClick={props.onReview} data-testid="review">
        {reviewLabel}
      </button>
    </section>
  );
}

function AssetSelect({
  value,
  balances,
  onChange,
  disabled,
}: {
  value: AssetId;
  balances: Balances;
  onChange(asset: AssetId): void;
  /** The asset on the other side, which can't be picked here. */
  disabled: AssetId;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div className="asset-select" ref={ref}>
      <button type="button" className="asset-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <AssetIcon asset={value} size={24} />
        <span className="asset-btn-text">
          <span>{value}</span>
          <span className="tiny muted">{ASSETS[value].standard === 'erc20' ? 'ERC-20' : CHAINS[ASSETS[value].chain].name}</span>
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul className="menu pop-in" role="listbox">
          {ASSET_IDS.map((id) => (
            <li key={id}>
              <button
                type="button"
                role="option"
                aria-selected={id === value}
                className="menu-item"
                disabled={id === disabled}
                onClick={() => {
                  onChange(id);
                  setOpen(false);
                }}
              >
                <AssetIcon asset={id} size={28} />
                <span className="menu-item-main">
                  <span>{id}</span>
                  <span className="tiny muted">{ASSETS[id].name}</span>
                </span>
                <span className="num small">{amount(balances[id], id)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
