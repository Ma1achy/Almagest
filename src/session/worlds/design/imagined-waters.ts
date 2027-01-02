import { direction } from '../../../core/math/geometry/cube';
import type { Vector3 } from '../../../core/math/vec';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { alienGround } from '../../../makers/life/alien/sites/ground';
import { isSea, seaOf, seaSeen } from '../../../makers/life/alien-seas/places';
import { onPlace } from '../../../makers/land/planet-sites/site-place';
import { lieOf } from '../../../makers/land/planet-sites/made/placed';
import type { DissolvedMatter } from '../../../makers/land/waters/light/optics';

export interface PlacedWater {
  readonly windMS?: readonly [eastMS: number, northMS: number];
  readonly matter?: DissolvedMatter;
  readonly level: 'sea' | 'pool';
  readonly bedM: (direction: Vector3, cellM: number) => number;
  readonly levelM: (direction: Vector3, cellM: number) => number | undefined;
}

export function imaginedWater({ land, radiusM }: Sphere): PlacedWater | undefined {
  const place = land?.place;
  if (!place?.alien) return;
  const { id } = place.alien, ground = alienGround(id), lie = lieOf(place, direction), base = place.level ?? 0;
  const at = (way: Vector3) => onPlace(lie, way, radiusM);
  const bedM = (way: Vector3, cellM: number) => { const { x, y } = at(way); return base + ground.bed(x, y, cellM); };
  if (!isSea(id)) return { level: 'pool', bedM, levelM: (way, cellM) => {
    const { x, y, share } = at(way), z = share > 0 ? ground.water(x, y, cellM) : null;
    return z === null || z <= ground.bed(x, y, cellM) ? undefined : base + z;
  } };
  const { sea: { chl, cdom, silt, chalk }, dyes, milk, wind } = seaSeen(seaOf(id));
  // source: makers/life/alien-seas/places.json, the dyes of a purple sea are the three bands of light/optics.ts at their full share
  const matter = { chlorophyllMgM3: chl, cdomPerM: cdom, siltGM3: silt, chalkPerM: chalk + milk, anoxicPurpleShare: dyes.length ? 1 : 0 };
  return { level: 'sea', matter, windMS: [wind, 0], bedM, levelM: () => 0 };
}
