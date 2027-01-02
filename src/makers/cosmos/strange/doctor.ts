import { sayFault, type Take } from '../../../universe/address/faces';
import type { Common } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { availableStrangeWorlds, STRANGE_WORLDS } from './catalogue';
import { readStrangeFromFaces } from './face';

export interface StrangeDoctorAsk {
  readonly seed: number;
  readonly address: string | null;
  readonly moment: Moment;
  readonly how: Common;
}

export interface StrangeDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export async function strangeDoctor(
  ask: StrangeDoctorAsk,
  take?: Take,
): Promise<StrangeDoctorLine> {
  const imaginedStrength = Math.max(
    ask.how.systems?.['strange-body.imaginedLand'] ?? 0,
    ask.how.systems?.['planet.imaginedLand'] ?? 0,
  );
  const openCount = availableStrangeWorlds(imaginedStrength).length;
  if (!take || !ask.address) {
    const interior = await take?.('interior');
    const unavailable = interior?.ok === false ? interior.error : undefined;
    const next = 'strange list';
    if (unavailable?.kind === 'not-loaded' || unavailable?.kind === 'circle') {
      return { of: 'strange worlds', state: 'fails', says: sayFault(unavailable), next };
    }
    const status = `${openCount} of ${STRANGE_WORLDS.length} world kinds active (imagined land ${imaginedStrength > 0 ? 'on' : 'off'}).`;
    return {
      of: 'strange worlds',
      state: 'healthy',
      says: unavailable ? `${status} ${sayFault(unavailable)}` : status,
      next,
    };
  }
  const reading = await readStrangeFromFaces(
    { address: ask.address, moment: ask.moment },
    ask.seed,
    take,
    { imaginedLand: imaginedStrength },
  );
  if (!reading.ok) {
    if (reading.error.kind === 'nothing-there') {
      return {
        of: 'strange worlds',
        state: 'healthy',
        says: `${openCount} of ${STRANGE_WORLDS.length} world kinds ready; visit a planet or moon to read its strange face.`,
        next: 'strange list',
      };
    }
    const detail = 'what' in reading.error ? reading.error.what : reading.error.kind;
    return {
      of: 'strange worlds',
      state: 'late',
      says: `Waiting on faces for ${ask.address}: ${detail}.`,
      next: 'strange list',
    };
  }
  const value = reading.value;
  return {
    of: 'strange worlds',
    state: 'healthy',
    says: `${value.record.name}: ${value.record.chemistry} ${value.figure.kind}, ${value.facesUsed.length} faces read (${value.missing.length} not in yet).`,
    next: `strange why ${ask.address}`,
  };
}
