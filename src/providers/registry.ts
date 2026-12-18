import {
  brambleApi,
  halcyonApi,
  kestrelApi,
  lanternfishApi,
  mosswellApi,
  orreryApi,
  pellucidApi,
  quillonApi,
  tesselApi,
} from '../mock-api/servers';
import type { ProviderId } from '../domain/quote';
import { bramble } from './adapters/bramble';
import { halcyon } from './adapters/halcyon';
import { kestrel } from './adapters/kestrel';
import { lanternfish } from './adapters/lanternfish';
import { mosswell } from './adapters/mosswell';
import { orrery } from './adapters/orrery';
import { pellucid } from './adapters/pellucid';
import { quillon } from './adapters/quillon';
import { tessel } from './adapters/tessel';
import { connect, type Provider } from './types';

export const PROVIDERS: readonly Provider[] = [
  connect(kestrel, kestrelApi),
  connect(halcyon, halcyonApi),
  connect(orrery, orreryApi),
  connect(bramble, brambleApi),
  connect(quillon, quillonApi),
  connect(lanternfish, lanternfishApi),
  connect(tessel, tesselApi),
  connect(mosswell, mosswellApi),
  connect(pellucid, pellucidApi),
];

export const PROVIDER_BY_ID = Object.fromEntries(PROVIDERS.map((p) => [p.info.id, p])) as Record<ProviderId, Provider>;
