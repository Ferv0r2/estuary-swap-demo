import { useCallback, useEffect, useRef, useState } from 'react';
import { diffSnapshots, planSwap, type Change, type SwapPlan, type WalletSnapshot } from '../domain/confirm';
import type { Quote, Trade } from '../domain/quote';
import { findViolation, type Violation } from '../domain/validation';
import { PROVIDER_BY_ID } from '../providers/registry';
import { quoteRoute } from '../engine/route';
import { mockTxHash } from '../mock-api/addresses';
import { amountWithSymbol } from './format';
import type { LogEntry } from './useQuotes';
import { wallet } from './world';

export const TRACK_STAGES = ['Awaiting deposit', 'Exchanging', 'Sending to you', 'Complete'] as const;
const STAGE_MS = [1_800, 2_000, 1_600];

/** The confirm-to-complete flow. One state at a time; illegal combinations can't be expressed. */
export type Flow =
  | { step: 'checking'; quote: Quote; requoting: boolean }
  | {
      step: 'review';
      quote: Quote;
      snapshot: WalletSnapshot;
      plan: SwapPlan;
      /** What moved between the form and this re-read. Non-empty means the user must accept again. */
      changes: Change[];
      accepted: boolean;
      approvedTx: string | null;
    }
  | { step: 'approving'; quote: Quote; plan: SwapPlan; changes: Change[] }
  | { step: 'submitting'; quote: Quote; plan: SwapPlan; stage: 'creating' | 'validating' | 'sending' }
  | { step: 'blocked'; quote: Quote; trade: Trade; violation: Violation }
  | {
      step: 'tracking';
      quote: Quote;
      trade: Trade;
      sent: bigint;
      depositTx: string;
      payoutTx: string;
      stage: number;
      stageTimes: number[];
    }
  | { step: 'failed'; quote: Quote; message: string };

type Log = (tone: LogEntry['tone'], text: string) => void;

export function useTradeFlow(log: Log) {
  const [flow, setFlow] = useState<Flow | null>(null);
  // Bumped on every start/close so late async results from an abandoned flow are ignored.
  const token = useRef(0);

  /**
   * Opens the confirm step for a quote. With `requote`, first asks the same
   * provider for a fresh quote (used for expired quotes and fallback providers).
   */
  const run = useCallback(
    async (shown: Quote, requote = false) => {
      const id = ++token.current;
      const live = () => id === token.current;
      const name = PROVIDER_BY_ID[shown.provider].info.name;
      setFlow({ step: 'checking', quote: shown, requoting: requote });
      let quote = shown;
      if (requote) {
        const req = { from: shown.from, to: shown.to, amountIn: shown.amountIn };
        const fresh = await quoteRoute(PROVIDER_BY_ID[shown.provider], req, new AbortController().signal).catch(() => null);
        if (!live()) return;
        if (!fresh) {
          setFlow({ step: 'failed', quote: shown, message: `${name} did not return a fresh quote` });
          return;
        }
        quote = fresh.quote;
        log('muted', `Fresh ${name} quote for confirm: ${amountWithSymbol(quote.amountOut, quote.to)}`);
        setFlow({ step: 'checking', quote, requoting: false });
      }
      const before = wallet.snapshot(quote);
      const after = await wallet.read(quote);
      if (!live()) return;
      const changes = diffSnapshots(quote, before, after);
      if (changes.length) log('warn', `Confirm re-read: ${changes.map((c) => c.field).join(', ')} changed since the form`);
      else log('muted', `Confirm re-read: balance, allowance and fee unchanged (${name})`);
      setFlow({
        step: 'review',
        quote,
        snapshot: after,
        plan: planSwap(quote, after),
        changes,
        accepted: changes.length === 0,
        approvedTx: null,
      });
    },
    [log],
  );

  const accept = useCallback(() => {
    setFlow((f) => (f?.step === 'review' ? { ...f, accepted: true } : f));
  }, []);

  const approve = useCallback(async () => {
    if (flow?.step !== 'review') return;
    const id = token.current;
    const { quote, plan, changes, snapshot } = flow;
    setFlow({ step: 'approving', quote, plan, changes });
    const tx = await wallet.approve(quote, quote.amountIn, snapshot.approveFee ?? 0n);
    if (id !== token.current) return;
    log('info', `Approved ${amountWithSymbol(quote.amountIn, quote.from)} for ${PROVIDER_BY_ID[quote.provider].info.name} router`);
    const fresh = wallet.snapshot(quote);
    setFlow({ step: 'review', quote, snapshot: fresh, plan: planSwap(quote, fresh), changes, accepted: true, approvedTx: tx });
  }, [flow, log]);

  const confirm = useCallback(async () => {
    if (flow?.step !== 'review') return;
    const id = token.current;
    const live = () => id === token.current;
    const { quote, plan } = flow;
    const provider = PROVIDER_BY_ID[quote.provider];
    setFlow({ step: 'submitting', quote, plan, stage: 'creating' });
    let trade: Trade;
    try {
      trade = (await provider.createTrade(quote, new AbortController().signal)).trade;
    } catch (error) {
      if (live()) setFlow({ step: 'failed', quote, message: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (!live()) return;
    setFlow({ step: 'submitting', quote, plan, stage: 'validating' });
    await new Promise((r) => setTimeout(r, 450));
    if (!live()) return;

    const violation = findViolation(trade, quote);
    if (violation) {
      log('error', `Blocked ${provider.info.name} trade before sending: ${violation.kind}`);
      setFlow({ step: 'blocked', quote, trade, violation });
      return;
    }

    setFlow({ step: 'submitting', quote, plan, stage: 'sending' });
    const sent = await wallet.send(plan, plan.networkFee.amount);
    if (!live()) return;
    log('info', `Sent exactly ${amountWithSymbol(sent.amount, quote.from)} to ${provider.info.name}`);
    setFlow({
      step: 'tracking',
      quote,
      trade,
      sent: sent.amount,
      depositTx: sent.txHash,
      payoutTx: mockTxHash(`payout:${trade.tradeId}`),
      stage: 0,
      stageTimes: [Date.now()],
    });
  }, [flow, log]);

  // Advance the simulated provider status while tracking.
  const tracking = flow?.step === 'tracking' ? flow : null;
  useEffect(() => {
    if (!tracking || tracking.stage >= TRACK_STAGES.length - 1) return;
    const timer = setTimeout(() => {
      const stage = tracking.stage + 1;
      if (stage === TRACK_STAGES.length - 1) wallet.credit(tracking.quote.to, tracking.quote.amountOut);
      setFlow({ ...tracking, stage, stageTimes: [...tracking.stageTimes, Date.now()] });
    }, STAGE_MS[tracking.stage]);
    return () => clearTimeout(timer);
  }, [tracking]);

  const close = useCallback(() => {
    token.current++;
    setFlow(null);
  }, []);

  return { flow, start: run, accept, approve, confirm, close };
}
