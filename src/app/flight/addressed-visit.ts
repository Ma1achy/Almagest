import { failed, succeeded, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { BareSession } from '../../session/index';
import type { VerbFault } from '../../session/plug/contract';
import { pictureMode } from '../picture/mode';
import { shotUniverse, type OtherUniverse, type ShotUniverse } from './shot-universe';
import type { BareSteer } from './steer';

interface FlightRequest {
  readonly address: string;
  readonly flags: Readonly<Record<string, string>>;
  readonly withinS: number;
  readonly arrive: boolean;
  readonly shot?: ShotUniverse;
}

type VisitFault = { readonly kind: 'not-ready' | 'view' | 'flight'; readonly message: string };
type Flight = Awaited<ReturnType<typeof import('../../ui/flight/address').goAddress>>;
type Arrival = Extract<Flight, { ok: true }>['value'];

export function addressedVisit(session: BareSession, steer: () => Promise<BareSteer | undefined>) {
  return {
    view(name: string): Result<{ view: string }, VisitFault> {
      const { lightView } = pictureMode(new URLSearchParams({ view: name }), false);
      if (name !== 'none' && lightView === undefined)
        return failed({ kind: 'view', message: 'Choose view none, light-picture/plain or light-picture/exact on the published page' });
      session.debug.system = lightView;
      session.markDirty();
      return succeeded({ view: lightView ?? 'none' });
    },
    async go(request: FlightRequest): Promise<Result<Arrival & { shot?: ShotUniverse }, VisitFault | OtherUniverse>> {
      const taken = request.shot && shotUniverse(session.obs, request.shot);
      if (taken && !taken.ok) return taken;
      // source: MEASURED, the built page (2 January 2027, 16aab81079), 1.2 s from asking for the Earth to standing there, for the code of a flight came one part after the other
      heard(Promise.all([import('../../session/flight/travel'), session.keeping(), session.faces()]), 'The code of a flight');
      const controls = await steer();
      if (!controls) return failed({ kind: 'not-ready', message: 'Wait for the first picture' } as const);
      const { goAddress } = await import('../../ui/flight/address');
      const result = await goAddress(session, controls, {}, request.address, request.flags, request.withinS, !request.arrive);
      if (result.ok) return succeeded({ ...result.value, ...taken && { shot: taken.value } });
      return failed({ kind: 'flight', message: await flightWords(result.error) });
    },
  };
}

async function flightWords(fault: VerbFault) {
  return fault.kind === 'usage' ? fault.say : (await import('../../session/plug/register')).sayFault(fault);
}
