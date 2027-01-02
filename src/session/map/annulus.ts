import { failed, succeeded } from '../../core/result';
import { interp } from '../../core/math/table';
import { ringsOf } from '../../kinds/cosmos/ring/record';
import type { WorldMap } from '../../kinds/land/planet/maps/record';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { RingOriginRecord } from '../../universe/births/gives';
import type { Ring } from '../../universe/systems/record';

type Annulus = NonNullable<WorldMap['annulus']>;

function annular(id: string, name: string, unit: string, low: number, high: number, annulus: Annulus): WorldMap {
  return { id, name, unit, group: 'Body', scale: { of: 'amount', low, high }, annulus, read: () => NaN };
}

export function ringMaps(ring: Ring, radiusM: number, origin: RingOriginRecord): WorldMap[] {
  const { sheets } = ringsOf(ring, radiusM, origin);
  const bounds = { innerM: origin.innerM, outerM: origin.outerM, axisymmetric: true as const };
  const opticalDepth = (atM: number) => sheets.reduce((total, sheet) => {
    const at = (atM / radiusM - sheet.r0) / sheet.dr;
    if (at < 0 || at > sheet.tau.length - 1) return total;
    const first = Math.min(sheet.tau.length - 2, Math.floor(at));
    const share = at - first;
    return total + sheet.tau[first]! * (1 - share) + sheet.tau[first + 1]! * share;
  }, 0);
  const high = sheets.reduce((total, sheet) => total + sheet.tau.reduce((a, b) => Math.max(a, b), 0), 0);
  return [
    annular('ring-depth', 'Ring optical depth', 'ratio', 0, high, { ...bounds, read: opticalDepth }),
    annular('ring-ice', 'Ice in the ring', 'mass share', 0, 1, { ...bounds, read: () => origin.matter.waterIceShare }),
  ];
}

export async function discMaps(take: Take, asked: PlaceAsked): Promise<Answer<{ name: string; maps: readonly WorldMap[] }>> {
  const face = await take('disc-profile');
  if (!face.ok) return face;
  const profile = await face.value.of(asked);
  if (!profile.ok) return profile;
  const rings = profile.value;
  if (rings.length < 2) return failed({ kind: 'part-not-in-yet', what: 'the resolved radial disc profile' });
  const radii = rings.map(ring => ring.radiusM);
  const bounds = { innerM: radii[0]!, outerM: radii.at(-1)!, axisymmetric: true as const };
  const map = (id: string, name: string, unit: string, values: readonly number[]) => annular(id, name, unit, Math.min(...values), Math.max(...values), {
    ...bounds, read: radiusM => interp(radiusM, radii, values),
  });
  return succeeded({ name: 'Accretion disc', maps: [
    map('disc-warmth', 'Disc temperature', 'K', rings.map(ring => ring.temperatureK)),
    map('disc-height', 'Disc height', 'm', rings.map(ring => ring.heightM)),
  ] });
}
