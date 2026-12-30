import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { stellarSurface } from './surface-reading';

type SurfaceVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
type Flags = Readonly<Record<string, string>>;

const usage = (say: string): Result<never, SurfaceVerbFault> => failed({ kind: 'usage', say });

function direction(latitudeDeg: number, longitudeDeg: number): Vector3 {
  const lat = latitudeDeg * Math.PI / 180, lon = longitudeDeg * Math.PI / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

export async function inspectStellarSurface(take: Take, address: string | null, moment: Moment, flags: Flags = {}): Promise<Result<unknown, SurfaceVerbFault>> {
  if (!address) return usage('Give a star address or use go star');
  const surface = await stellarSurface(take, { address, moment });
  if (!surface.ok) return surface;
  const { activity, pole, radiusM, dipoleT } = surface.value;
  const [latitudeDeg, longitudeDeg, ...more] = (flags.spot ?? '0,0').split(',').map(Number);
  const cellM = Number(flags.cell ?? radiusM / 100), heightM = Number(flags.height ?? 0), distanceM = Number(flags.distance ?? 215 * radiusM);
  if (more.length || ![latitudeDeg, longitudeDeg].every(Number.isFinite)) return usage('Give --spot as latitude,longitude in degrees');
  if (![cellM, heightM, distanceM].every(Number.isFinite)) return usage('Give --cell, --height and --distance in metres');
  const at = direction(latitudeDeg!, longitudeDeg!);
  const skin = surface.value.skin({ direction: at, cellM, heightM });
  if (!skin.ok) return skin;
  const wind = surface.value.wind(distanceM), cell = surface.value.cellAt(at), loop = surface.value.loopAt(at);
  return succeeded({
    address, moment, pole, radiusM, dipoleT, activity,
    spot: { latitudeDeg, longitudeDeg, cellM, heightM, ...skin.value },
    cell: cell.ok ? cell.value : cell.error.kind,
    loop: loop.ok ? loop.value : loop.error.kind,
    flares: surface.value.flares(),
    wind: wind.ok ? { distanceM, ...wind.value } : wind.error,
    why: activity.spots.length
      ? `${activity.spots.length} pairs of spots cover ${(100 * activity.spotCoverShare).toPrecision(2)} per cent of it, from its spin and its depth of rising gas`
      : 'No spots: its outer layers do not turn over, or it is too slow to wind up a field',
  });
}
