import { ASSETS, type AssetId } from '../domain/assets';
import { formatAmount, toNumber } from '../domain/units';

/** Display precision per asset: enough to see differences between quotes. */
const DISPLAY_DIGITS: Record<AssetId, number> = { BTC: 6, ETH: 5, USDT: 2, USDC: 2, SOL: 4, XRP: 2, ATOM: 3 };

export function amount(value: bigint, asset: AssetId, digits = DISPLAY_DIGITS[asset]): string {
  return formatAmount(value, ASSETS[asset].decimals, digits);
}

export function amountWithSymbol(value: bigint, asset: AssetId, digits?: number): string {
  return `${amount(value, asset, digits)} ${asset}`;
}

/** Quote amounts get two more digits than balances, so near-equal quotes are distinguishable. */
export function quoteAmount(value: bigint, asset: AssetId): string {
  const digits = DISPLAY_DIGITS[asset] + 2;
  const [whole, fraction = ''] = amount(value, asset, digits).split('.');
  return `${whole}.${fraction.padEnd(digits, '0')}`;
}

const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function usd(value: bigint, asset: AssetId): string {
  const dollars = toNumber(value, ASSETS[asset].decimals) * ASSETS[asset].usd;
  return dollars > 0 && dollars < 0.01 ? '<$0.01' : usdFormat.format(dollars);
}

export function shortAddress(address: string): string {
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

export function eta(seconds: number): string {
  if (seconds < 90) return `~${seconds}s`;
  return `~${Math.round(seconds / 60)} min`;
}

export function percentDiff(value: bigint, reference: bigint): string {
  if (reference === 0n) return '';
  const bp = Number(((value - reference) * 1_000_000n) / reference) / 10_000;
  return `${bp > 0 ? '+' : ''}${bp.toFixed(2)}%`;
}

/** "1 BTC = 64,293.10 USDT", oriented so the number is at least 1. */
export function rateLine(q: { from: AssetId; to: AssetId; amountIn: bigint; amountOut: bigint }): string {
  const fromUnit = 10n ** BigInt(ASSETS[q.from].decimals);
  const toUnit = 10n ** BigInt(ASSETS[q.to].decimals);
  const outPerIn = (q.amountOut * fromUnit) / q.amountIn;
  if (q.amountOut === 0n) return '—';
  if (outPerIn >= toUnit) return `1 ${q.from} = ${amount(outPerIn, q.to)} ${q.to}`;
  const inPerOut = (q.amountIn * toUnit) / q.amountOut;
  return `1 ${q.to} = ${amount(inPerOut, q.from)} ${q.from}`;
}
