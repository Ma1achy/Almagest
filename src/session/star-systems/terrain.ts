import type { InsideProfile } from '../../makers/cosmos/interiors/face';
import { strangeRecordOf } from '../../makers/cosmos/strange/of-body';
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
  const record = strangeRecordOf(system, body, land.seed, inside);
  const datum = datumOf(record.shape);
  const minerals = surfaceMinerals(record);
  const surface = datum || minerals ? { ...land, datum, minerals } : land;
  shaped.set(land, surface);
  return surface;
}
