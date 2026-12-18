// Simulated provider HTTP APIs. Each returns its own raw shape; the adapters in
// src/providers/adapters turn those into Quote and Trade. Nothing here is real.
import { ASSETS, type AssetId, type Chain } from '../domain/assets';
import type { ProviderId, Quote, QuoteRequest } from '../domain/quote';
import { formatUnits, parseUnits, toNumber } from '../domain/units';
import type { BrambleQuote, BrambleTrade } from '../providers/adapters/bramble';
import type { HalcyonQuote, HalcyonTrade } from '../providers/adapters/halcyon';
import type { KestrelQuote, KestrelTrade } from '../providers/adapters/kestrel';
import type { LanternfishQuote, LanternfishTrade } from '../providers/adapters/lanternfish';
import type { MosswellQuote, MosswellTrade } from '../providers/adapters/mosswell';
import type { OrreryQuote, OrreryTrade } from '../providers/adapters/orrery';
import type { PellucidQuote, PellucidTrade } from '../providers/adapters/pellucid';
import type { QuillonQuote, QuillonTrade } from '../providers/adapters/quillon';
import type { TesselQuote, TesselTrade } from '../providers/adapters/tessel';
import type { ProviderApi } from '../providers/types';
import { mockAddress, mockTag } from './addresses';
import { dec, latencyFor, limitsFor, rateFor, wait } from './market';
import { scenario, type ForcedViolation } from './scenario';

export const ROUTERS = {
  tessel: '0x7e55e1a0c4f3b2d9e8a1c6b5f4d3e2a1b0c9d8e7',
  pellucid: '0x9e11c1d0aa52b7c3e4f5061728394a5b6c7d8e9f',
} as const;

export const SLOW_EXTRA_MS = 4_000;

const counters = new Map<string, number>();
function nextSeq(key: string): number {
  const n = counters.get(key) ?? 0;
  counters.set(key, n + 1);
  return n;
}

/** Latency, cancellation and the dev "slow provider" control, shared by every mock API. */
async function respond<T>(id: ProviderId, kind: 'quote' | 'trade', signal: AbortSignal, build: (seq: number) => T): Promise<T> {
  const seq = nextSeq(`${id}:${kind}`);
  const slow = kind === 'quote' && scenario.get().slowProvider === id;
  if (id === 'quillon' && kind === 'quote') {
    const mode = scenario.get().quillonTimeouts;
    if (mode === 'always' || (mode === 'auto' && seq % 2 === 0)) {
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
  }
  // A slowed provider also ignores cancellation, like a response already on the wire.
  await wait(latencyFor(id, seq) + (slow ? SLOW_EXTRA_MS : 0), slow ? undefined : signal);
  return build(seq);
}

interface Market {
  x: number;
  rate: number;
  from: AssetId;
  to: AssetId;
  fromDec: number;
  toDec: number;
  limits: { min: number; max: number };
}

function market(id: ProviderId, req: QuoteRequest): Market {
  const from = ASSETS[req.from];
  const to = ASSETS[req.to];
  return {
    x: toNumber(req.amountIn, from.decimals),
    rate: rateFor(id, req.from, req.to),
    from: req.from,
    to: req.to,
    fromDec: from.decimals,
    toDec: to.decimals,
    limits: limitsFor(id, req.from),
  };
}

const base = (x: number, decimals: number) => parseUnits(dec(x, decimals), decimals).toString();
const rateStr = (x: number) => dec(x, 14);
const usdIn = (asset: AssetId, usd: number) => usd / ASSETS[asset].usd;
const inSeconds = (s: number) => new Date(Date.now() + s * 1000).toISOString();

function depositFor(id: ProviderId, quote: Quote, seq: number) {
  const asset = ASSETS[quote.from];
  return {
    address: mockAddress(asset.chain, `${id}${seq}${quote.quoteId}`),
    memo: asset.memo ? mockTag(`${id}${seq}`) : null,
    amount: formatUnits(quote.amountIn, asset.decimals),
  };
}

const TICKER_NETWORK: Record<Chain, string> = { bitcoin: 'BTC', ethereum: 'ERC20', solana: 'SOL', xrpl: 'XRP', cosmos: 'ATOM' };
const ORRERY_NETWORK: Record<Chain, string> = {
  bitcoin: 'bitcoin',
  ethereum: 'eth-mainnet',
  solana: 'solana',
  xrpl: 'ripple',
  cosmos: 'cosmoshub-4',
};

export const kestrelApi: ProviderApi<KestrelQuote, KestrelTrade> = {
  quote: (req, signal) =>
    respond('kestrel', 'quote', signal, (seq) => {
      const m = market('kestrel', req);
      return {
        id: `ke_${seq}_${m.from}${m.to}`.toLowerCase(),
        pair: `${m.from}_${m.to}`.toLowerCase(),
        rate: rateStr(m.rate),
        fee: dec(usdIn(m.to, 1.5), m.toDec),
        minAmount: dec(m.limits.min, m.fromDec),
        maxAmount: dec(m.limits.max, m.fromDec),
        rateType: 'float',
        ttl: 30,
        eta: '10-30',
      };
    }),
  createTrade: (quote, signal) =>
    respond('kestrel', 'trade', signal, (seq) => {
      const d = depositFor('kestrel', quote, seq);
      return {
        id: `ke_tr_${seq}`,
        payinAddress: d.address,
        payinExtraId: d.memo,
        network: TICKER_NETWORK[ASSETS[quote.from].chain],
        amountExpectedFrom: d.amount,
      };
    }),
};

export const halcyonApi: ProviderApi<HalcyonQuote, HalcyonTrade> = {
  quote: (req, signal) =>
    respond('halcyon', 'quote', signal, (seq) => {
      const m = market('halcyon', req);
      const gross = m.x * m.rate;
      const fee = gross * 0.002;
      return {
        result: {
          quote_id: `hq-${seq.toString().padStart(6, '0')}`,
          amount_from: req.amountIn.toString(),
          amount_to: base(gross - fee, m.toDec),
          fee_included: true,
          fee_to: base(fee, m.toDec),
          fixed: true,
          valid_for_sec: 45,
          limits: { from_min: base(m.limits.min, m.fromDec), from_max: base(m.limits.max, m.fromDec) },
          eta_minutes: 20,
        },
      };
    }),
  createTrade: (quote, signal) =>
    respond('halcyon', 'trade', signal, (seq) => {
      const d = depositFor('halcyon', quote, seq);
      return {
        result: {
          order_id: `ho-${seq.toString().padStart(6, '0')}`,
          deposit: { address: d.address, network: ASSETS[quote.from].chain, tag: d.memo },
          amount_from: quote.amountIn.toString(),
          limits: { from_min: quote.limits.min.toString(), from_max: quote.limits.max.toString() },
        },
      };
    }),
};

export const orreryApi: ProviderApi<OrreryQuote, OrreryTrade> = {
  quote: (req, signal) =>
    respond('orrery', 'quote', signal, (seq) => {
      const m = market('orrery', req);
      return {
        data: {
          reference: `ORR${(48_210 + seq).toString(36).toUpperCase()}`,
          price: Number(m.rate.toPrecision(10)),
          serviceFeePct: 0.4,
          kind: 'floating',
          minimumDeposit: Number(m.limits.min.toFixed(6)),
          maximumDeposit: Number(m.limits.max.toFixed(2)),
          expiresAt: inSeconds(30),
          estimatedSeconds: 480,
        },
      };
    }),
  createTrade: (quote, signal) =>
    respond('orrery', 'trade', signal, (seq) => {
      const d = depositFor('orrery', quote, seq);
      return {
        data: {
          reference: `ORT${(91_400 + seq).toString(36).toUpperCase()}`,
          depositAddress: d.address,
          chain: ORRERY_NETWORK[ASSETS[quote.from].chain],
          ...(d.memo ? { memo: d.memo } : {}),
          expectedDeposit: Number(d.amount),
        },
      };
    }),
};

export const brambleApi: ProviderApi<BrambleQuote, BrambleTrade> = {
  quote: (req, signal) =>
    respond('bramble', 'quote', signal, (seq) => {
      const m = market('bramble', req);
      const gross = m.x * m.rate;
      const fee = gross * 0.0035;
      return {
        quoteId: `br_${(7_300 + seq).toString(16)}`,
        fromAmount: formatUnits(req.amountIn, m.fromDec),
        toAmount: dec(gross - fee, m.toDec),
        includesFees: true,
        feeBreakdown: { service: dec(fee, m.toDec) },
        rateMode: 'FIXED',
        bounds: { lower: dec(m.limits.min, m.fromDec), upper: dec(m.limits.max, m.fromDec) },
        expiry: inSeconds(40),
        etaMinutes: [10, 25],
      };
    }),
  createTrade: (quote, signal) =>
    respond('bramble', 'trade', signal, (seq) => {
      const d = depositFor('bramble', quote, seq);
      const decimals = ASSETS[quote.from].decimals;
      return {
        order: {
          id: `br_o_${seq}`,
          pay: { address: d.address, network: ASSETS[quote.from].chain, memo: d.memo, amount: d.amount },
          bounds: { lower: formatUnits(quote.limits.min, decimals), upper: formatUnits(quote.limits.max, decimals) },
        },
      };
    }),
};

export const quillonApi: ProviderApi<QuillonQuote, QuillonTrade> = {
  quote: (req, signal) =>
    respond('quillon', 'quote', signal, (seq) => {
      const m = market('quillon', req);
      const gross = m.x * m.rate;
      return {
        quote_ref: `qln-${seq}`,
        estimated_out_base_units: base(gross, m.toDec),
        fee_base_units: base(gross * 0.0015, m.toDec),
        min_in_base_units: base(m.limits.min, m.fromDec),
        max_in_base_units: base(m.limits.max, m.fromDec),
        floating: true,
        deadline_unix: Math.floor(Date.now() / 1000) + 30,
        eta_s: 600,
      };
    }),
  createTrade: (quote, signal) =>
    respond('quillon', 'trade', signal, (seq) => {
      const d = depositFor('quillon', quote, seq);
      return {
        trade_ref: `qln-t-${seq}`,
        deposit_address: d.address,
        deposit_chain: TICKER_NETWORK[ASSETS[quote.from].chain],
        deposit_tag: d.memo,
        deposit_base_units: quote.amountIn.toString(),
      };
    }),
};

/** Auto mode cycles through failures so a session sees them without dev controls. */
function lanternfishViolation(seq: number, from: AssetId): ForcedViolation | null {
  const mode = scenario.get().lanternfishViolation;
  if (mode === 'none') return null;
  if (mode !== 'auto') return mode;
  if (seq % 4 === 0) return 'wrong-network';
  if (seq % 4 === 2) return ASSETS[from].memo ? 'missing-memo' : 'amount-out-of-limits';
  return null;
}

export const lanternfishApi: ProviderApi<LanternfishQuote, LanternfishTrade> = {
  quote: (req, signal) =>
    respond('lanternfish', 'quote', signal, (seq) => {
      const m = market('lanternfish', req);
      return {
        quote: {
          token: `lf.${(0x5a17 + seq * 7919).toString(16)}`,
          from_amount: formatUnits(req.amountIn, m.fromDec),
          to_amount_gross: dec(m.x * m.rate, m.toDec),
          payout_fee: dec(usdIn(m.to, 1), m.toDec),
          fixed: false,
          ttl_ms: 30_000,
          limits: { deposit_min: dec(m.limits.min, m.fromDec), deposit_max: dec(m.limits.max, m.fromDec) },
          eta: { min: 5, max: 20 },
        },
      };
    }),
  createTrade: (quote, signal) =>
    respond('lanternfish', 'trade', signal, (seq) => {
      const asset = ASSETS[quote.from];
      const d = depositFor('lanternfish', quote, seq);
      const violation = lanternfishViolation(seq, quote.from);
      const x = toNumber(quote.amountIn, asset.decimals);
      const limits = limitsFor('lanternfish', quote.from);
      return {
        trade: {
          token: `lf.t.${seq}`,
          deposit:
            violation === 'wrong-network'
              ? { address: mockAddress('ethereum', `lf-bsc-${seq}`), network: 'BSC', memo: d.memo }
              : { address: d.address, network: TICKER_NETWORK[asset.chain], memo: violation === 'missing-memo' ? null : d.memo },
          amount: d.amount,
          limits: {
            deposit_min: dec(limits.min, asset.decimals),
            deposit_max: dec(violation === 'amount-out-of-limits' ? x * 0.8 : limits.max, asset.decimals),
          },
        },
      };
    }),
};

export const tesselApi: ProviderApi<TesselQuote, TesselTrade> = {
  quote: (req, signal) =>
    respond('tessel', 'quote', signal, (seq) => {
      const m = market('tessel', req);
      return {
        q: `t${(0xbeef + seq).toString(16)}`,
        r: rateStr(m.rate),
        f_bps: 20,
        lo: base(m.limits.min, m.fromDec),
        hi: base(m.limits.max, m.fromDec),
        ttl: 20,
        mode: 'fixed',
        to: ROUTERS.tessel,
        blocks: 3,
      };
    }),
  createTrade: (quote, signal) =>
    respond('tessel', 'trade', signal, (seq) => ({
      q: quote.quoteId,
      tx: { to: ROUTERS.tessel, chainId: 1, data: `0x5ae401dc${seq.toString(16).padStart(8, '0')}` },
      amount_base_units: quote.amountIn.toString(),
      lo: quote.limits.min.toString(),
      hi: quote.limits.max.toString(),
    })),
};

export const mosswellApi: ProviderApi<MosswellQuote, MosswellTrade> = {
  quote: (req, signal) =>
    respond('mosswell', 'quote', signal, (seq) => {
      const m = market('mosswell', req);
      const serviceFee = m.x * 0.003;
      const networkFee = usdIn(m.to, 1);
      return {
        id: `mw-${seq}-${m.from}${m.to}`,
        amounts: {
          in: { value: formatUnits(req.amountIn, m.fromDec), unit: m.from },
          out: { value: dec((m.x - serviceFee) * m.rate - networkFee, m.toDec), unit: m.to },
        },
        fees: [
          { type: 'service', value: dec(serviceFee, m.fromDec), unit: m.from },
          { type: 'network', value: dec(networkFee, m.toDec), unit: m.to },
        ],
        fixed: true,
        expires: inSeconds(60),
        range: {
          min: { value: dec(m.limits.min, m.fromDec), unit: m.from },
          max: { value: dec(m.limits.max, m.fromDec), unit: m.from },
        },
        durationSeconds: 1500,
      };
    }),
  createTrade: (quote, signal) =>
    respond('mosswell', 'trade', signal, (seq) => {
      const d = depositFor('mosswell', quote, seq);
      return {
        id: `mw-t-${seq}`,
        payIn: {
          address: d.address,
          network: ASSETS[quote.from].chain,
          memo: d.memo,
          amount: { value: d.amount, unit: quote.from },
        },
      };
    }),
};

export const pellucidApi: ProviderApi<PellucidQuote, PellucidTrade> = {
  quote: (req, signal) =>
    respond('pellucid', 'quote', signal, (seq) => {
      const m = market('pellucid', req);
      const fee = m.x * 0.001;
      const limits = { minInput: Number(m.limits.min.toFixed(6)), maxInput: Number(m.limits.max.toFixed(2)) };
      return {
        quoteId: `pq_${(1_000 + seq).toString()}`,
        amountIn: m.x,
        amountOutExpected: Number(((m.x - fee) * m.rate).toFixed(Math.min(m.toDec, 8))),
        protocolFee: { amount: Number(fee.toFixed(6)), token: m.from },
        rate: 'fixed',
        validUntil: Date.now() + 30_000,
        ...limits,
        routerAddress: ROUTERS.pellucid,
        estimatedSeconds: 45,
      };
    }),
  createTrade: (quote, signal) =>
    respond('pellucid', 'trade', signal, () => {
      const decimals = ASSETS[quote.from].decimals;
      return {
        quoteId: quote.quoteId,
        transaction: { to: ROUTERS.pellucid, network: 'ethereum' },
        input: { amount: toNumber(quote.amountIn, decimals) },
        minInput: toNumber(quote.limits.min, decimals),
        maxInput: toNumber(quote.limits.max, decimals),
      };
    }),
};
