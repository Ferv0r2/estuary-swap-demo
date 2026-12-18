import { useSyncExternalStore } from 'react';
import { scenario } from '../mock-api/scenario';
import { MockWallet } from '../mock-api/wallet';

/** The one simulated wallet/chain the app talks to. */
export const wallet = new MockWallet();

export function useWalletState() {
  return useSyncExternalStore(wallet.state.subscribe, wallet.state.get);
}

export function useScenario() {
  return useSyncExternalStore(scenario.subscribe, scenario.get);
}
