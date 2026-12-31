import type { BareSteer } from '../flight/steer';
import type { BareSession } from '../../session/index';
import type { VerbAsk } from '../../session/plug/contract';
import type { Measurements } from '../../session/profile/measure';
import type { Waits } from '../../ui/agent/settled';
import { placeOf } from '../../ui/agent/serve.dev';

export interface MeasureAsk {
  readonly session: BareSession;
  readonly waits: Waits;
  readonly request: VerbAsk;
  readonly steer: () => Promise<BareSteer>;
}

export function measureVisit(session: BareSession, waits: Waits, steer: MeasureAsk['steer']): Measurements {
  return {
    bench: request => import('./routes/file.dev').then(m => m.benchFile({ session, waits, request, steer })),
    gate: request => import('./gate/gate.dev').then(m => m.gate({ session, waits, request, steer })),
    proof: request => import('./bench/proof/index.dev').then(m => m.proof({ session, waits, request, steer })),
    record: request => import('./record.dev').then(m => m.recordScreen(request)),
    stamp: () => import('./capture/read-stamp.dev').then(m => m.readStamp(placeOf(session).build)),
    watch: request => import('./frame/watch.dev').then(m => m.watch({ session, waits, request, steer })),
  };
}
