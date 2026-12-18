import type { ReactNode } from 'react';
import type { ProviderId } from '../domain/quote';
import { scenario, type Scenario } from '../mock-api/scenario';
import { WALLET_PRESETS } from '../mock-api/wallet';
import { PROVIDERS } from '../providers/registry';
import { Beaker, Close } from './icons';
import { useScenario, wallet } from './world';

function update(patch: Partial<Scenario>) {
  scenario.set((s) => ({ ...s, ...patch }));
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange(v: T): void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label, hint, testId }: { checked: boolean; onChange(v: boolean): void; label: string; hint: string; testId: string }) {
  return (
    <label className="toggle-row">
      <span>
        {label}
        <span className="tiny muted block">{hint}</span>
      </span>
      <input type="checkbox" className="toggle" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dc-group">
      <h3 className="label">{title}</h3>
      {children}
    </section>
  );
}

export function DemoControls({ onClose }: { onClose(): void }) {
  const s = useScenario();
  const armed = s.onNextConfirm;
  return (
    <aside className="drawer slide-in" aria-label="Demo controls" data-testid="demo-controls">
      <header className="drawer-head">
        <h2 className="title">
          <Beaker size={18} /> Demo controls
        </h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close demo controls">
          <Close size={18} />
        </button>
      </header>

      <Group title="Latency">
        <label className="field-label small" htmlFor="slow">
          Slow provider · +4 s, ignores cancel
        </label>
        <select
          id="slow"
          className="select"
          value={s.slowProvider ?? ''}
          onChange={(e) => update({ slowProvider: (e.target.value || null) as ProviderId | null })}
          data-testid="slow-provider"
        >
          <option value="">None</option>
          {PROVIDERS.map((p) => (
            <option key={p.info.id} value={p.info.id}>
              {p.info.name}
            </option>
          ))}
        </select>
        <p className="tiny muted">Change the amount while it is pending. Its late answer is dropped, see the request log.</p>
      </Group>

      <Group title="Quillon timeouts">
        <Segmented
          label="Quillon timeouts"
          value={s.quillonTimeouts}
          options={[
            ['auto', 'Every other'],
            ['always', 'Always'],
            ['never', 'Never'],
          ]}
          onChange={(v) => update({ quillonTimeouts: v })}
        />
      </Group>

      <Group title="Lanternfish trade response">
        <select
          className="select"
          value={s.lanternfishViolation}
          onChange={(e) => update({ lanternfishViolation: e.target.value as Scenario['lanternfishViolation'] })}
          data-testid="lanternfish-violation"
        >
          <option value="auto">Auto · breaks spec 1 in 2</option>
          <option value="none">Always valid</option>
          <option value="wrong-network">Wrong deposit network</option>
          <option value="missing-memo">Missing memo / tag (XRP, ATOM)</option>
          <option value="amount-out-of-limits">Amount outside its limits</option>
        </select>
      </Group>

      <Group title="Chain changes on next confirm">
        <Toggle
          label="Gas price spike"
          hint="Gas price 18 → 33 gwei"
          checked={armed.networkFee}
          onChange={(v) => update({ onNextConfirm: { ...armed, networkFee: v } })}
          testId="arm-fee"
        />
        <Toggle
          label="Balance drop"
          hint="Another transaction spends 9%"
          checked={armed.balance}
          onChange={(v) => update({ onNextConfirm: { ...armed, balance: v } })}
          testId="arm-balance"
        />
        <Toggle
          label="Allowance revoked"
          hint="Router allowance reset to 0"
          checked={armed.allowance}
          onChange={(v) => update({ onNextConfirm: { ...armed, allowance: v } })}
          testId="arm-allowance"
        />
      </Group>

      <Group title="Wallet">
        <div className="btn-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => wallet.setBalances(WALLET_PRESETS.default)}>
            Default balances
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => wallet.setBalances(WALLET_PRESETS.lowEth)} data-testid="preset-low-eth">
            Low ETH (0.0009)
          </button>
        </div>
      </Group>
    </aside>
  );
}
