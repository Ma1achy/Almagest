import { len, type Vector3 } from '../../../../core/math/vec';
import { positionAt, type Frame } from '../../../../core/physics/frames/coordinates';
import type { Moment } from '../../../../universe/time/clock';
import { failed, succeeded } from '../../../../core/result';
import type { SightMass } from '../../../../makers/cosmos/galaxy/physics/gives';
import type { Answer } from '../../../../universe/address/faces';
import { gravityRadius } from '../../../simulate/light/lens/bend';
import type { Lens } from '../../../simulate/light/lens/gives';
import type { Sight } from '../../picture/projection';

export interface Bending { readonly system: string; readonly frame: Frame; readonly moment: Moment }
export interface MassAhead {
  readonly address: string;
  readonly wayInCamera: Vector3;
  readonly distanceM: number;
  readonly distanceRg: number;
  readonly einsteinRad: number;
}

// source: a system of make.ts holds some tens of bodies
const MOST_BODIES = 512;
// source: OURS, a ring narrower than this moves no star by a pixel
const LEAST_RING_PX = 1.5;

function ahead({ address, massKg, offsetM, profile }: SightMass, sight: Sight, focalPx: number): MassAhead | undefined {
  const distanceM = len(offsetM), radiusM = gravityRadius(massKg), wayInCamera = sight.camera(offsetM).map(x => x / distanceM) as Vector3;
  // source: Einstein 1936, Science 84, 506, the ring of a far source, sqrt(4 G M / (c² D))
  const einsteinRad = Math.sqrt(4 * radiusM / distanceM), hiddenRad = profile.kind === 'opaque-sphere' ? profile.radiusM / distanceM : 0;
  if (!(distanceM > 3 * radiusM && einsteinRad * focalPx >= LEAST_RING_PX && einsteinRad > hiddenRad)) return undefined;
  return { address, wayInCamera, distanceM, distanceRg: distanceM / radiusM, einsteinRad };
}

export function strongestAhead(lens: Lens, frame: Frame, sight: Sight, focalPx: number): Answer<MassAhead | undefined> {
  if (!lens.matterAlong) return failed({ kind: 'part-not-in-yet', what: 'the masses that bend the light of the sky' });
  const from = positionAt(frame, sight.eye);
  const found = lens.matterAlong({ from, direction: [0, 0, 1], wideRad: Math.PI, farthestM: Number.MAX_VALUE }, MOST_BODIES);
  if (!found.ok) return found;
  const seen = found.value.records.flatMap(record => ahead(record, sight, focalPx) ?? []);
  return succeeded(seen.reduce<MassAhead | undefined>((best, one) => !best || one.einsteinRad > best.einsteinRad ? one : best, undefined));
}
