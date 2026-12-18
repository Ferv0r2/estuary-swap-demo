import { useCallback, useMemo, useRef, useState } from 'react';
import { ASSETS, type AssetId } from './domain/assets';
import { planSwap } from './domain/confirm';
import { checkFunds } from './domain/funds';
import type { ProviderId, Quote, QuoteRequest } from './domain/quote';
import { rankQuotes } from './domain/ranking';
import { tryParseUnits } from './domain/units';
import { ACCOUNT } from './mock-api/wallet';
import { BalancesCard } from './ui/BalancesCard';
import { DemoControls } from './ui/DemoControls';
import { shortAddress } from './ui/format';
import { Beaker, Wallet } from './ui/icons';
import { Inspector } from './ui/Inspector';
import { QuoteList } from './ui/QuoteList';
import { SwapCard } from './ui/SwapCard';
import { TradeDialog } from './ui/TradeDialog';
import { useQuotes, type LogEntry } from './ui/useQuotes';
import { TRACK_STAGES, useTradeFlow } from './ui/useTradeFlow';
import { useScenario, useWalletState, wallet } from './ui/world';

export function App() {
  const { balances } = useWalletState();
  const scenario = useScenario();
  const [from, setFrom] = useState<AssetId>('USDT');
  const [to, setTo] = useState<AssetId>('BTC');
  const [amountText, setAmountText] = useState('2500');
  const [picked, setPicked] = useState<ProviderId | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);

  const amountIn = tryParseUnits(amountText, ASSETS[from].decimals);
  const request = useMemo<QuoteRequest | null>(
    () => (amountIn && amountIn > 0n ? { from, to, amountIn } : null),
    [from, to, amountIn],
  );

  const logRef = useRef<(tone: LogEntry['tone'], text: string) => void>(() => {});
  const log = useCallback((tone: LogEntry['tone'], text: string) => logRef.current(tone, text), []);
  const trade = useTradeFlow(log);
  const quotes = useQuotes(request, trade.flow !== null);
  logRef.current = quotes.pushLog;

  const okQuotes = Object.values(quotes.results).flatMap((r) => (r?.status === 'ok' ? [r.quote] : []));
  const ranked = rankQuotes(okQuotes);
  const selectedId = picked && okQuotes.some((q) => q.provider === picked) ? picked : ranked.best;
  const selected: Quote | null = ranked.quotes.find((q) => q.provider === selectedId) ?? null;

  const snapshot = selected ? wallet.snapshot(selected) : wallet.snapshotFor(from);
  const plan = selected ? planSwap(selected, snapshot) : null;
  const funds =
    plan?.funds ??
    (amountIn
      ? checkFunds({ asset: from, amount: amountIn, balance: snapshot.balance, networkFee: snapshot.swapFee, feeBalance: snapshot.feeBalance })
      : null);
  const ownFee = ASSETS[from].feeAsset === from;
  const maxSendable = ownFee ? (snapshot.balance > snapshot.swapFee ? snapshot.balance - snapshot.swapFee : 0n) : snapshot.balance;

  const states = Object.values(quotes.results);
  const quotesState = !request
    ? 'idle'
    : okQuotes.length > 0
      ? 'ready'
      : states.length === 0 || states.some((r) => r?.status === 'loading')
        ? 'loading'
        : 'empty';

  const setAsset = (side: 'from' | 'to', asset: AssetId) => (side === 'from' ? setFrom(asset) : setTo(asset));
  const armedCount = Object.values(scenario.onNextConfirm).filter(Boolean).length + (scenario.slowProvider ? 1 : 0);

  return (
    <div className={`app ${controlsOpen ? 'with-drawer' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span className="brand-name">Estuary</span>
          <span className="brand-tag">Swap</span>
        </div>
        <div className="topbar-right">
          <span className="net-pill">
            <span className="net-dot" /> Mock network
          </span>
          <span className="account-pill">
            <Wallet size={16} />
            <span className="mono">{shortAddress(ACCOUNT.ETH)}</span>
          </span>
          <button
            type="button"
            className={`btn btn-secondary btn-sm ${controlsOpen ? 'is-on' : ''}`}
            onClick={() => setControlsOpen((o) => !o)}
            data-testid="open-controls"
          >
            <Beaker size={16} />
            <span className="hide-sm">Demo controls</span>
            {armedCount > 0 && <span className="count">{armedCount}</span>}
          </button>
        </div>
      </header>

      <main className="layout">
        <div className="col-form">
          <SwapCard
            from={from}
            to={to}
            amountText={amountText}
            amountIn={amountIn}
            balances={balances}
            quote={selected}
            plan={plan}
            funds={funds}
            quotesState={quotesState}
            maxSendable={maxSendable}
            onAmountChange={setAmountText}
            onAssetChange={setAsset}
            onFlip={() => {
              setFrom(to);
              setTo(from);
            }}
            onReview={() => selected && trade.start(selected)}
          />
          <BalancesCard balances={balances} />
        </div>
        <div className="col-quotes">
          <QuoteList
            results={quotes.results}
            roundStartedAt={quotes.round.startedAt}
            paused={trade.flow !== null}
            to={to}
            hasRequest={request !== null}
            selected={selectedId}
            onSelect={setPicked}
            onRefresh={quotes.refresh}
          />
        </div>
        <div className="col-full">
          <Inspector results={quotes.results} selected={selectedId} log={quotes.log} />
        </div>
      </main>

      <footer className="footer tiny muted">
        <span>Demo: mock data, no real funds.</span>
        <span>Estuary and all provider names are fictional.</span>
      </footer>

      {controlsOpen && <DemoControls onClose={() => setControlsOpen(false)} />}

      {trade.flow && (
        <TradeDialog
          flow={trade.flow}
          alternatives={ranked.quotes}
          onAccept={trade.accept}
          onApprove={trade.approve}
          onConfirm={trade.confirm}
          onChoose={(q) => {
            setPicked(q.provider);
            void trade.start(q, true);
          }}
          onClose={() => {
            // A finished swap clears the form, like any wallet after a send.
            if (trade.flow?.step === 'tracking' && trade.flow.stage === TRACK_STAGES.length - 1) setAmountText('');
            trade.close();
          }}
          onRequote={(q) => void trade.start(q, true)}
        />
      )}
    </div>
  );
}

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="logo">
      <rect width="28" height="28" rx="8" fill="var(--accent)" />
      <path d="M6 9.5c4 0 5 4.5 8 4.5s4-4.5 8-4.5" stroke="#06130F" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M6 18.5c4 0 5-4.5 8-4.5s4 4.5 8 4.5" stroke="#06130F" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}
