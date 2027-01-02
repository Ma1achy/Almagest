import { clamp } from '../../../../core/math/vec';
import { broken, failed, succeeded, type Result } from '../../../../core/result';
import { told, type CragCore, type CragPlace } from './index';

// source: rust/src/land/places.rs wall and solids, glacial/valley.rs layered limestone
export const bedrock = (place: CragPlace) => place === 'lake' || place === 'valley' ? 'limestone' : place;

export interface CragStrata {
  rock: string;
  loose: number;
  snow: number;
  soil: number;
  leaves: number;
}

export function layers(place: CragPlace, cover: Float32Array): CragStrata {
  if ((cover.length !== 1 && cover.length !== 3) || !cover.every(Number.isFinite) || cover.length === 1 && Math.abs(cover[0]!) > 1)
    broken('Return one signed wall share or the loose rock, snow and turf shares of the crag floor');
  const rock = bedrock(place);
  if (cover.length === 1) {
    const part = cover[0]!;
    return { rock, loose: Math.max(0, part), snow: Math.max(0, -part), soil: 0, leaves: 0 };
  }
  const snow = clamp(cover[1]!, 0, 1);
  const loose = (1 - snow) * clamp(cover[0]!, 0, 1);
  const soil = 1 - snow - loose;
  const leaves = soil * clamp(cover[2]!, 0, 1);
  return { rock, loose, snow, soil: soil - leaves, leaves };
}

export function strata(core: CragCore, place: CragPlace, xM: number, yM: number, zM: number, normal: () => readonly number[], cellM: number): Result<CragStrata, { kind: 'part-not-in-yet'; what: string }> {
  if (!core.cover) return failed({ kind: 'part-not-in-yet', what: 'crag deposits in the loaded maker' });
  const n = normal();
  core.cover(xM, yM, zM, n[0]!, n[1]!, n[2]!, cellM);
  return succeeded(layers(place, told(core)));
}
