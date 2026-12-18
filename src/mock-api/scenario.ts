import type { ProviderId } from '../domain/quote';
import { createStore } from './store';

export type ForcedViolation = 'wrong-network' | 'missing-memo' | 'amount-out-of-limits';

/** Dev controls. Everything that makes the mock world misbehave on purpose lives here. */
export interface Scenario {
  /** Adds 6 s of latency to one provider and makes it ignore cancellation. */
  slowProvider: ProviderId | null;
  quillonTimeouts: 'auto' | 'always' | 'never';
  lanternfishViolation: 'auto' | 'none' | ForcedViolation;
  /** One-shot changes applied to the chain the next time the confirm step re-reads it. */
  onNextConfirm: { networkFee: boolean; balance: boolean; allowance: boolean };
}

export const DEFAULT_SCENARIO: Scenario = {
  slowProvider: null,
  quillonTimeouts: 'auto',
  lanternfishViolation: 'auto',
  onNextConfirm: { networkFee: false, balance: false, allowance: false },
};

export const scenario = createStore<Scenario>(DEFAULT_SCENARIO);
