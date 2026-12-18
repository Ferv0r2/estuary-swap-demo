import { ASSET_IDS, ASSETS } from '../domain/assets';
import { toNumber } from '../domain/units';
import type { Balances } from '../mock-api/wallet';
import { AssetIcon } from './Avatars';
import { amount, usd } from './format';

const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function BalancesCard({ balances }: { balances: Balances }) {
  const total = ASSET_IDS.reduce((sum, id) => sum + toNumber(balances[id], ASSETS[id].decimals) * ASSETS[id].usd, 0);
  return (
    <section className="card balances" aria-label="Balances">
      <header className="balances-head">
        <span className="label">Wallet</span>
        <span className="num balances-total">{usdFormat.format(total)}</span>
      </header>
      <ul className="balance-list">
        {ASSET_IDS.map((id) => (
          <li key={id}>
            <AssetIcon asset={id} size={22} />
            <span className="balance-asset">{id}</span>
            <span className="num">{amount(balances[id], id)}</span>
            <span className="num muted balance-usd">{usd(balances[id], id)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
