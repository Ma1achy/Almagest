import type { Take } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import { stellarSurface } from '../surface-reading';
import { inspectStellarVariable } from '../inspect-look';

export interface StarCheck { readonly of: string; readonly state: 'healthy' | 'late' | 'fails'; readonly says: string; readonly next?: string }

const of = 'Stars';

export async function checkStar(address: string | null, moment: Moment, take?: Take): Promise<StarCheck> {
  const place = address ? placeParts(address) : null;
  if (!address || !place?.ok || !place.value.star || !take) return { of, state: 'late', says: 'Select a star to check its surface and wind.' };
  const next = 'stellar surface ' + address;
  const star = await stellarSurface(take, { address, moment });
  if (!star.ok) return { of, state: star.error.kind === 'circle' || star.error.kind === 'not-loaded' ? 'fails' : 'late', says: star.error.kind, next };
  const skin = star.value.skin({ direction: [1, 0, 0], cellM: 2 * Math.PI * star.value.radiusM });
  if (!skin.ok) return { of, state: 'late', says: skin.error.kind, next };
  if (!(skin.value.temperatureK > 0 && Number.isFinite(skin.value.fieldT))) return { of, state: 'fails', says: 'A shining star must have a warmth and a field.', next };
  const variable = await inspectStellarVariable(take, address, moment);
  if (variable.ok) {
    const v = variable.value as { readonly radiusScale: number; readonly temperatureScale: number };
    if (!(v.radiusScale > 0 && v.temperatureScale > 0 && Number.isFinite(v.radiusScale) && Number.isFinite(v.temperatureScale))) {
      return { of, state: 'fails', says: 'Stellar variability produced a non-physical radius or temperature scale.', next: 'stellar variable ' + address };
    }
  }
  return { of, state: 'healthy', says: 'Surface warmth, field and variability checked.' };
}
