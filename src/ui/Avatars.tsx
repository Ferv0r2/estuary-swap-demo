import type { AssetId } from '../domain/assets';
import type { ProviderId } from '../domain/quote';
import { PROVIDER_BY_ID } from '../providers/registry';

// Coin logos from CoinMarketCap's public image CDN, bundled so the demo stays offline.
const ASSET_ICON = import.meta.glob<string>('../assets/coins/*.png', { eager: true, import: 'default' });

export function AssetIcon({ asset, size = 24 }: { asset: AssetId; size?: number }) {
  return (
    <img
      className="asset-icon"
      src={ASSET_ICON[`../assets/coins/${asset}.png`]}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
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
