import { magnitude, scale, sub } from '../../../../core/math/vec';
import { PC_PER_KPC, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { Answer, AnswerFault, Face, PlaceAsked, Take } from '../../../../universe/address/faces';
import { placeParts, type PlaceParts } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import type { GalaxyLaws } from '../laws/face';
import type { GalaxyLawsError, Vec3Kpc } from '../laws/types';

export interface GalaxyVerbAsk {
  readonly args: readonly string[];
  readonly take: Take;
  readonly moment: Moment;
}
export type GalaxyVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export const inParsecs = (pointKpc: Vec3Kpc) => scale(pointKpc, PC_PER_KPC);
export const inKiloparsecs = (pointPc: Vec3) => scale(pointPc, 1 / PC_PER_KPC);

export function reading<T>(result: Result<T, GalaxyLawsError>): Answer<T> {
  if (result.ok) return result;
  const error = result.error;
  const outside = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'galaxy', says });
  switch (error.kind) {
    case 'bad-coordinates': return outside('Give finite coordinates at ' + error.where);
    case 'bad-parameter': return outside(error.field + ' ' + error.reason);
    case 'moment-out-of-range': return outside('Choose a time within the clock range instead of ' + error.ticks);
    case 'unknown-quantity': return outside('Choose from ' + error.available.join(', '));
    case 'not-found': return failed({ kind: 'nothing-there', address: error.address, what: error.reason });
    case 'not-in-yet': return failed({ kind: 'part-not-in-yet', what: error.what });
    case 'usage': return outside(error.say);
    default: return unhandled(error);
  }
}

export function inGalaxy<T>(take: Take, sample: (laws: GalaxyLaws, asked: PlaceAsked, parts: PlaceParts) => Answer<T>): Face<T> {
  return {
    async of(asked): Promise<Answer<T>> {
      const parts = placeParts(asked.address);
      if (!parts.ok) return failed({ kind: 'nothing-there', what: 'galaxy', address: asked.address });
      const face = await take('galaxy');
      if (!face.ok) return face;
      const laws = await face.value.of({ address: parts.value.galaxy, moment: asked.moment });
      if (!laws.ok) return laws;
      return sample(laws.value, asked, parts.value);
    },
  };
}

export function pointPc(args: readonly string[]) {
  const [x, y, z] = args.map(Number);
  return args.length === 3 && args.every(value => value.trim() && Number.isFinite(Number(value)))
    ? succeeded<Vec3>([x!, y!, z!])
    : failed({ kind: 'usage', say: 'Give three finite coordinates in parsecs.' });
}

export function nearestRegions<T extends { atPc: Vec3; radiusPc: number }>(
  regions: readonly T[], middlePc: Vec3, radiusPc: number, most: number,
) {
  const hits: { region: T; distancePc: number }[] = [];
  for (const region of regions) {
    const distancePc = magnitude(sub(region.atPc, middlePc));
    if (distancePc <= radiusPc + region.radiusPc) hits.push({ region, distancePc });
  }
  return hits.sort((a, b) => a.distancePc - b.distancePc).slice(0, Math.max(0, most));
}
