// Amounts live as bigint in the asset's smallest unit. Provider APIs hand us
// decimals, smallest-unit strings and JSON floats; these helpers are the only
// place that converts between them.

const RATE_DECIMALS = 18;

export function pow10(n: number): bigint {
  return 10n ** BigInt(n);
}

/** Parses a non-negative decimal string. Extra fraction digits are truncated (rounded down). */
export function parseUnits(value: string, decimals: number): bigint {
  const trimmed = value.trim();
  if (!/^\d*\.?\d*$/.test(trimmed) || trimmed === '' || trimmed === '.') {
    throw new Error(`Not a decimal amount: "${value}"`);
  }
  const [whole = '', fraction = ''] = trimmed.split('.');
  const frac = fraction.slice(0, decimals).padEnd(decimals, '0');
  return BigInt(whole || '0') * pow10(decimals) + BigInt(frac || '0');
}

/** Like parseUnits, but returns null for anything a user might type mid-edit. */
export function tryParseUnits(value: string, decimals: number): bigint | null {
  try {
    return parseUnits(value, decimals);
  } catch {
    return null;
  }
}

/** JSON numbers can arrive as 1e-7; turn them into a plain decimal string first. */
export function numberToDecimal(n: number): string {
  if (!Number.isFinite(n) || n < 0) throw new Error(`Not a usable number: ${n}`);
  if (!/e/i.test(String(n))) return String(n);
  return n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatUnits(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const base = pow10(decimals);
  const whole = abs / base;
  const fraction = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** amount (in `inDecimals`) × decimal rate → amount in `outDecimals`, rounded down. */
export function mulRate(amount: bigint, rate: string, inDecimals: number, outDecimals: number): bigint {
  const scaledRate = parseUnits(rate, RATE_DECIMALS);
  return (amount * scaledRate * pow10(outDecimals)) / (pow10(inDecimals) * pow10(RATE_DECIMALS));
}

/** Basis points of an amount, rounded down. */
export function bps(amount: bigint, basisPoints: number): bigint {
  return (amount * BigInt(Math.round(basisPoints * 100))) / 1_000_000n;
}

export function convertDecimals(amount: bigint, fromDecimals: number, toDecimals: number): bigint {
  return toDecimals >= fromDecimals
    ? amount * pow10(toDecimals - fromDecimals)
    : amount / pow10(fromDecimals - toDecimals);
}

/** Human display: grouped whole part, at most `maxFraction` fraction digits, rounded down. */
export function formatAmount(value: bigint, decimals: number, maxFraction = 6): string {
  const full = formatUnits(value, decimals);
  const [whole = '0', fraction = ''] = full.replace('-', '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let frac = fraction.slice(0, maxFraction).replace(/0+$/, '');
  if (!frac && fraction && whole === '0') {
    // Keep tiny non-zero values visible instead of printing "0".
    const firstSignificant = fraction.search(/[1-9]/);
    frac = fraction.slice(0, firstSignificant + 2).replace(/0+$/, '');
  }
  return `${value < 0n ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

export function toNumber(value: bigint, decimals: number): number {
  return Number(formatUnits(value, decimals));
}
