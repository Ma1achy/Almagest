import { type Birth, bodies } from '../../../makers/cosmos/discs/planet-forming-disc';
import type { BirthTables } from './made.gpu';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { starSpec, planetLight, otherStar } from './optics';

const STAR_SHOWN = .02;
export const shownOf = (b: Birth, um: readonly number[]) => b.second ? b.second.shown[um[0]! < 1 ? 0 : 1] : STAR_SHOWN;
export function pointsOf(b: Birth, flow: BirthTables['flow'], um: readonly number[]): { at: Vector3; flux: number[] }[] {
  const bare = starSpec({ ...b, rim: 0 }, um), rim = starSpec(b, um).map((x, i) => 4 * Math.PI * (x - bare[i]!) * shownOf(b, um)), all: { at: Vector3; flux: number[] }[] = [{ at: [0, 0, 0], flux: rim }], young = flow ? bodies(b, flow) : [];
  if (b.planets) for (const p of young) all.push({ at: p.pos, flux: planetLight(um, !!b.second) });
  if (b.other && young[0]) all.push({ at: young[0].pos, flux: otherStar(b.other.lum, b.other.teff, um) });
  return all.slice(0, 6);
}
