export type Chain = 'bitcoin' | 'ethereum' | 'solana' | 'xrpl' | 'cosmos';
export type AssetId = 'BTC' | 'ETH' | 'USDT' | 'USDC' | 'SOL' | 'XRP' | 'ATOM';

export interface ChainInfo {
  name: string;
  /** What a valid deposit address on this chain looks like. */
  addressPattern: RegExp;
}

export const CHAINS: Record<Chain, ChainInfo> = {
  bitcoin: { name: 'Bitcoin', addressPattern: /^bc1[02-9ac-hj-np-z]{25,59}$/ },
  ethereum: { name: 'Ethereum', addressPattern: /^0x[0-9a-fA-F]{40}$/ },
  solana: { name: 'Solana', addressPattern: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ },
  xrpl: { name: 'XRP Ledger', addressPattern: /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/ },
  cosmos: { name: 'Cosmos Hub', addressPattern: /^cosmos1[02-9ac-hj-np-z]{38}$/ },
};

export interface Asset {
  id: AssetId;
  name: string;
  chain: Chain;
  decimals: number;
  /** ERC-20 tokens need an approval before a router contract can pull them. */
  standard: 'native' | 'erc20';
  /** The native coin that pays this asset's network fee. */
  feeAsset: AssetId;
  /** Deposits to shared exchange addresses are credited by tag/memo. */
  memo: { label: 'Destination tag' | 'Memo' } | null;
  /** Mock reference price, used for USD labels and the mock market only. */
  usd: number;
}

export const ASSETS: Record<AssetId, Asset> = {
  BTC: { id: 'BTC', name: 'Bitcoin', chain: 'bitcoin', decimals: 8, standard: 'native', feeAsset: 'BTC', memo: null, usd: 64_250 },
  ETH: { id: 'ETH', name: 'Ether', chain: 'ethereum', decimals: 18, standard: 'native', feeAsset: 'ETH', memo: null, usd: 3_180 },
  USDT: { id: 'USDT', name: 'Tether USD', chain: 'ethereum', decimals: 6, standard: 'erc20', feeAsset: 'ETH', memo: null, usd: 1 },
  USDC: { id: 'USDC', name: 'USD Coin', chain: 'ethereum', decimals: 6, standard: 'erc20', feeAsset: 'ETH', memo: null, usd: 1 },
  SOL: { id: 'SOL', name: 'Solana', chain: 'solana', decimals: 9, standard: 'native', feeAsset: 'SOL', memo: null, usd: 142.6 },
  XRP: { id: 'XRP', name: 'XRP', chain: 'xrpl', decimals: 6, standard: 'native', feeAsset: 'XRP', memo: { label: 'Destination tag' }, usd: 0.62 },
  ATOM: { id: 'ATOM', name: 'Cosmos', chain: 'cosmos', decimals: 6, standard: 'native', feeAsset: 'ATOM', memo: { label: 'Memo' }, usd: 8.4 },
};

export const ASSET_IDS = Object.keys(ASSETS) as AssetId[];

/** The intermediate asset used when no provider quotes a pair directly. */
export const HUB_ASSET: AssetId = 'USDT';

/** Pairs no provider lists as a direct market in this mock world. */
const NO_DIRECT_MARKET = new Set(['XRP:SOL', 'SOL:XRP', 'ATOM:SOL', 'SOL:ATOM', 'XRP:ATOM', 'ATOM:XRP']);

export function hasDirectMarket(from: AssetId, to: AssetId): boolean {
  return from !== to && !NO_DIRECT_MARKET.has(`${from}:${to}`);
}
