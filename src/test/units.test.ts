import { describe, expect, it } from 'vitest';
import { formatAmount, mulRate, numberToDecimal, parseUnits } from '../domain/units';

describe('amount conversion', () => {
  it('parses decimal strings into base units, rounding extra digits down', () => {
    expect(parseUnits('2500', 6)).toBe(2_500_000_000n);
    expect(parseUnits('0.123456789', 8)).toBe(12_345_678n);
    expect(() => parseUnits('1e-7', 8)).toThrow();
  });

  it('expands JSON floats that JavaScript prints in exponent form', () => {
    expect(numberToDecimal(1.5e-7)).toBe('0.00000015');
    expect(parseUnits(numberToDecimal(1.5e-7), 18)).toBe(150_000_000_000n);
  });

  it('multiplies across different decimals without floating point', () => {
    // 1.5 ETH (18 dec) at 3180.25 USDT/ETH → 4770.375 USDT (6 dec)
    expect(mulRate(1_500_000_000_000_000_000n, '3180.25', 18, 6)).toBe(4_770_375_000n);
  });

  it('formats for display with grouping and keeps tiny values visible', () => {
    expect(formatAmount(4_820_550_000n, 6, 2)).toBe('4,820.55');
    expect(formatAmount(1_170_000_000_000n, 18, 4)).toBe('0.0000011');
  });
});
