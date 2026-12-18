import type { Chain } from '../domain/assets';

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const HEX = '0123456789abcdef';

function chars(alphabet: string, length: number, seed: string): string {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let out = '';
  for (let i = 0; i < length; i++) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) + i;
    out += alphabet[Math.abs(h) % alphabet.length];
  }
  return out;
}

/** Deterministic, well-formed mock address for a chain. */
export function mockAddress(chain: Chain, seed: string): string {
  switch (chain) {
    case 'bitcoin':
      return `bc1q${chars(BECH32, 38, seed)}`;
    case 'ethereum':
      return `0x${chars(HEX, 40, seed)}`;
    case 'solana':
      return chars(BASE58, 44, seed);
    case 'xrpl':
      return `r${chars(BASE58, 33, seed)}`;
    case 'cosmos':
      return `cosmos1${chars(BECH32, 38, seed)}`;
  }
}

export function mockTag(seed: string): string {
  return String(100_000_000 + (parseInt(chars('0123456789', 8, seed), 10) % 900_000_000));
}

export function mockTxHash(seed: string): string {
  return `0x${chars(HEX, 64, seed)}`;
}
