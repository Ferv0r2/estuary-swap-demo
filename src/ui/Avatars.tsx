import type { AssetId } from '../domain/assets';
import type { ProviderId } from '../domain/quote';
import { PROVIDER_BY_ID } from '../providers/registry';

const ASSET_STYLE: Record<AssetId, { bg: string; glyph: string }> = {
  BTC: { bg: '#E8923A', glyph: '₿' },
  ETH: { bg: '#6C7BD9', glyph: 'Ξ' },
  USDT: { bg: '#3FA284', glyph: '₮' },
  USDC: { bg: '#3B7DD8', glyph: '$' },
  SOL: { bg: '#8B5CF6', glyph: '◎' },
  XRP: { bg: '#4B5563', glyph: '✕' },
  ATOM: { bg: '#3A3F6B', glyph: 'A' },
};

export function AssetIcon({ asset, size = 24 }: { asset: AssetId; size?: number }) {
  const { bg, glyph } = ASSET_STYLE[asset];
  return (
    <span className="asset-icon" style={{ width: size, height: size, background: bg, fontSize: size * 0.5 }} aria-hidden="true">
      {glyph}
    </span>
  );
}

export function ProviderAvatar({ provider, size = 32 }: { provider: ProviderId; size?: number }) {
  const { hue, monogram } = PROVIDER_BY_ID[provider].info;
  return (
    <span
      className="provider-avatar"
      style={{
        width: size,
        height: size,
        background: `oklch(0.34 0.07 ${hue})`,
        color: `oklch(0.9 0.08 ${hue})`,
        fontSize: size * 0.38,
      }}
      aria-hidden="true"
    >
      {monogram}
    </span>
  );
}
