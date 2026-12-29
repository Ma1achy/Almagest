import { succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';

export interface PastHealth { readonly exact: boolean; readonly says: string }

export async function pastHealth(address: string | null, moment: Moment, take: Take): Promise<Result<PastHealth | null, AnswerFault>> {
  const parts = address === null ? undefined : placeParts(address);
  if (!parts?.ok || !parts.value.body) return succeeded(null);
  const [planets, faces] = await Promise.all([take('planet'), take('worldPast')]);
  if (!planets.ok) return planets;
  if (!faces.ok) return faces;
  const asked = { address: address!, moment: 0n };
  const [planet, past] = await Promise.all([planets.value.of(asked), faces.value.of(asked)]);
  if (!planet.ok) return planet;
  if (!past.ok) return past;
  const today = await past.value.at(0n);
  if (!today.ok) return succeeded({ exact: false, says: 'The past of this world has no state for today: ' + today.error.kind });
  const air = planet.value.body.air, gap = Math.abs(today.value.airPa - air);
  const exact = gap <= 1e-9 * Math.max(1, air);
  const later = await past.value.at(moment);
  return succeeded({
    exact,
    says: (exact ? 'The past ends at the world of today' : `The past ends at ${today.value.airPa} Pa of air, the world has ${air} Pa`)
      + (later.ok ? `; at the clock it has ${later.value.airPa.toPrecision(3)} Pa and ${later.value.warmthK.toPrecision(4)} K` : ''),
  });
}
