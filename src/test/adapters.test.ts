import { describe, expect, it } from 'vitest';
import type { Quote, QuoteRequest } from '../domain/quote';
import { bramble } from '../providers/adapters/bramble';
import { halcyon } from '../providers/adapters/halcyon';
import { kestrel } from '../providers/adapters/kestrel';
import { lanternfish } from '../providers/adapters/lanternfish';
import { mosswell } from '../providers/adapters/mosswell';
import { orrery } from '../providers/adapters/orrery';
import { pellucid } from '../providers/adapters/pellucid';
import { quillon } from '../providers/adapters/quillon';
import { tessel } from '../providers/adapters/tessel';

// 2,500 USDT → BTC. USDT has 6 decimals, BTC has 8.
const req: QuoteRequest = { from: 'USDT', to: 'BTC', amountIn: 2_500_000_000n };
const receivedAt = 1_700_000_000_000;
const ROUTER = '0x7e55e1a0c4f3b2d9e8a1c6b5f4d3e2a1b0c9d8e7';

function expectQuote(actual: Quote, expected: Partial<Quote>) {
  expect(actual).toMatchObject({ from: 'USDT', to: 'BTC', amountIn: 2_500_000_000n, route: ['USDT', 'BTC'], ...expected });
}

describe('adapter normalization (raw provider shape → Quote)', () => {
  it('Kestrel: decimal rate × amount, minus a separate payout fee; TTL seconds; ETA range', () => {
    const quote = kestrel.normalizeQuote(
      { id: 'ke_1', pair: 'usdt_btc', rate: '0.0000155', fee: '0.00002', minAmount: '25', maxAmount: '150000', rateType: 'float', ttl: 30, eta: '10-30' },
      req,
      receivedAt,
    );
    // 2500 × 0.0000155 = 0.03875 BTC = 3,875,000 sat, minus 2,000 sat fee.
    expectQuote(quote, {
      provider: 'kestrel',
      amountOut: 3_873_000n,
      fees: [{ asset: 'BTC', amount: 2_000n }],
      rateType: 'floating',
      limits: { min: 25_000_000n, max: 150_000_000_000n },
      expiresAt: receivedAt + 30_000,
      etaSeconds: 1_800,
      settlement: { kind: 'deposit' },
    });
  });

  it('Halcyon: absolute base-unit amount with fee already included; fixed rate', () => {
    const quote = halcyon.normalizeQuote(
      {
        result: {
          quote_id: 'hq-1',
          amount_from: '2500000000',
          amount_to: '3860000',
          fee_included: true,
          fee_to: '7750',
          fixed: true,
          valid_for_sec: 45,
          limits: { from_min: '50000000', from_max: '100000000000' },
          eta_minutes: 20,
        },
      },
      req,
      receivedAt,
    );
    expectQuote(quote, {
      amountOut: 3_860_000n,
      fees: [{ asset: 'BTC', amount: 7_750n }],
      rateType: 'fixed',
      limits: { min: 50_000_000n, max: 100_000_000_000n },
      expiresAt: receivedAt + 45_000,
      etaSeconds: 1_200,
    });
  });

  it('Orrery: JSON float price, percentage fee from payout, ISO expiry', () => {
    const quote = orrery.normalizeQuote(
      {
        data: {
          reference: 'ORR1',
          price: 0.0000155,
          serviceFeePct: 0.4,
          kind: 'floating',
          minimumDeposit: 20,
          maximumDeposit: 250000,
          expiresAt: '2023-11-14T22:14:20.000Z',
          estimatedSeconds: 480,
        },
      },
      req,
      receivedAt,
    );
    // 3,875,000 sat gross, 0.4% = 15,500 sat fee.
    expectQuote(quote, {
      amountOut: 3_859_500n,
      fees: [{ asset: 'BTC', amount: 15_500n }],
      rateType: 'floating',
      limits: { min: 20_000_000n, max: 250_000_000_000n },
      expiresAt: Date.parse('2023-11-14T22:14:20.000Z'),
      etaSeconds: 480,
    });
  });

  it('Bramble: decimal net amount, fee included, limits as bounds, ISO expiry', () => {
    const quote = bramble.normalizeQuote(
      {
        quoteId: 'br_1',
        fromAmount: '2500',
        toAmount: '0.03861',
        includesFees: true,
        feeBreakdown: { service: '0.00013563' },
        rateMode: 'FIXED',
        bounds: { lower: '30', upper: '80000' },
        expiry: '2023-11-14T22:14:30.000Z',
        etaMinutes: [10, 25],
      },
      req,
      receivedAt,
    );
    expectQuote(quote, {
      amountOut: 3_861_000n,
      fees: [{ asset: 'BTC', amount: 13_563n }],
      rateType: 'fixed',
      limits: { min: 30_000_000n, max: 80_000_000_000n },
      expiresAt: Date.parse('2023-11-14T22:14:30.000Z'),
      etaSeconds: 1_500,
    });
  });

  it('Quillon: base-unit gross minus separate fee; deadline in unix seconds', () => {
    const quote = quillon.normalizeQuote(
      {
        quote_ref: 'qln-1',
        estimated_out_base_units: '3876000',
        fee_base_units: '5814',
        min_in_base_units: '20000000',
        max_in_base_units: '50000000000',
        floating: true,
        deadline_unix: 1_700_000_030,
        eta_s: 600,
      },
      req,
      receivedAt,
    );
    expectQuote(quote, {
      amountOut: 3_870_186n,
      fees: [{ asset: 'BTC', amount: 5_814n }],
      limits: { min: 20_000_000n, max: 50_000_000_000n },
      expiresAt: 1_700_000_030_000,
      etaSeconds: 600,
    });
  });

  it('Lanternfish: decimal gross minus payout fee; TTL in milliseconds', () => {
    const quote = lanternfish.normalizeQuote(
      {
        quote: {
          token: 'lf.1',
          from_amount: '2500',
          to_amount_gross: '0.0389',
          payout_fee: '0.0000156',
          fixed: false,
          ttl_ms: 30_000,
          limits: { deposit_min: '40', deposit_max: '60000' },
          eta: { min: 5, max: 20 },
        },
      },
      req,
      receivedAt,
    );
    expectQuote(quote, {
      amountOut: 3_888_440n,
      fees: [{ asset: 'BTC', amount: 1_560n }],
      rateType: 'floating',
      limits: { min: 40_000_000n, max: 60_000_000_000n },
      expiresAt: receivedAt + 30_000,
      etaSeconds: 1_200,
    });
  });

  it('Tessel: router quote with fee in basis points, ETA in blocks, spender for approval', () => {
    const quote = tessel.normalizeQuote(
      { q: 't1', r: '0.0000155', f_bps: 20, lo: '10000000', hi: '500000000000', ttl: 20, mode: 'fixed', to: ROUTER, blocks: 3 },
      req,
      receivedAt,
    );
    // 3,875,000 sat gross, 20 bps = 7,750 sat.
    expectQuote(quote, {
      amountOut: 3_867_250n,
      fees: [{ asset: 'BTC', amount: 7_750n }],
      rateType: 'fixed',
      limits: { min: 10_000_000n, max: 500_000_000_000n },
      expiresAt: receivedAt + 20_000,
      etaSeconds: 36,
      settlement: { kind: 'router', spender: ROUTER },
    });
  });

  it('Mosswell: money objects with units; fees in mixed assets keep their own asset', () => {
    const quote = mosswell.normalizeQuote(
      {
        id: 'mw-1',
        amounts: { in: { value: '2500', unit: 'USDT' }, out: { value: '0.03855', unit: 'BTC' } },
        fees: [
          { type: 'service', value: '7.5', unit: 'USDT' },
          { type: 'network', value: '0.0000156', unit: 'BTC' },
        ],
        fixed: true,
        expires: '2023-11-14T22:14:50.000Z',
        range: { min: { value: '50', unit: 'USDT' }, max: { value: '120000', unit: 'USDT' } },
        durationSeconds: 1500,
      },
      req,
      receivedAt,
    );
    expectQuote(quote, {
      amountOut: 3_855_000n,
      fees: [
        { asset: 'USDT', amount: 7_500_000n },
        { asset: 'BTC', amount: 1_560n },
      ],
      rateType: 'fixed',
      limits: { min: 50_000_000n, max: 120_000_000_000n },
      etaSeconds: 1_500,
    });
  });

  it('Pellucid: JSON float net output, fee in the input asset, expiry as epoch ms', () => {
    const quote = pellucid.normalizeQuote(
      {
        quoteId: 'pq_1',
        amountIn: 2500,
        amountOutExpected: 0.03867123,
        protocolFee: { amount: 2.5, token: 'USDT' },
        rate: 'fixed',
        validUntil: 1_700_000_030_000,
        minInput: 10,
        maxInput: 500000,
        routerAddress: ROUTER,
        estimatedSeconds: 45,
      },
      req,
      receivedAt,
    );
    expectQuote(quote, {
      amountOut: 3_867_123n,
      fees: [{ asset: 'USDT', amount: 2_500_000n }],
      limits: { min: 10_000_000n, max: 500_000_000_000n },
      expiresAt: 1_700_000_030_000,
      etaSeconds: 45,
      settlement: { kind: 'router', spender: ROUTER },
    });
  });
});
