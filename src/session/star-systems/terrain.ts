import { broken } from '../../core/result';
import { insideInputFromBody, solveInside, type InsideProfile } from '../../makers/cosmos/interiors/face';
import { deriveRecordFromFaces } from '../../makers/cosmos/strange/face';
import { surfaceMinerals } from '../../makers/land/planet-sites/land/ground/minerals';
import { datumOf } from '../../makers/land/planet-sites/land/ground/datum';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import type { Body, StarSystem } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';
import { elapsedGyr } from '../../universe/time/now';

const shaped = new WeakMap<Land, Land>();

export const landAtDate = (land: Land, moment: Moment): Land => ({ ...land, elapsedGyr: elapsedGyr(moment) });

export function terrainOf(system: StarSystem, body: Body, land: Land, inside?: InsideProfile): Land {
  if (land.small) return land;
  const held = shaped.get(land);
  if (held) return held;
  if (!inside) {
    const solved = solveInside(insideInputFromBody(system, body));
    if (!solved.ok) return broken('Supply a valid generated body for ground ' + body.id + ' ' + JSON.stringify(solved.error));
    inside = solved.value;
  }
  const record = deriveRecordFromFaces(land.seed, { system, body, interior: inside });
  const datum = datumOf(record.shape);
  const minerals = surfaceMinerals(record);
  const surface = datum || minerals ? { ...land, datum, minerals } : land;
  shaped.set(land, surface);
  return surface;
}
