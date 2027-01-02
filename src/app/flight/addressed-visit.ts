import { failed, succeeded, type Result } from '../../core/result';
import type { BareSession } from '../../session/index';
import type { VerbFault } from '../../session/plug/contract';
import { pictureMode } from '../picture/mode';
import type { BareSteer } from './steer';

interface FlightRequest {
  readonly address: string;
  readonly flags: Readonly<Record<string, string>>;
  readonly withinS: number;
  readonly arrive: boolean;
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
    async go(request: FlightRequest): Promise<Result<Arrival, VisitFault>> {
      const controls = await steer();
      if (!controls) return failed({ kind: 'not-ready', message: 'Wait for the first picture' } as const);
      const { goAddress } = await import('../../ui/flight/address');
      const result = await goAddress(session, controls, {}, request.address, request.flags, request.withinS, !request.arrive);
      return result.ok ? result : failed({ kind: 'flight', message: await flightWords(result.error) });
    },
  };
}

async function flightWords(fault: VerbFault) {
  return fault.kind === 'usage' ? fault.say : (await import('../../session/plug/register')).sayFault(fault);
}
