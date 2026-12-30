import { failed, succeeded } from '../../../core/result';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { molar } from '../../../makers/land/planet-sites/living/record';
import { siteOf } from '../../../makers/land/planet-sites/site-place';
import { recordedSite } from '../../../makers/land/terrain/site';
import { openWaters, type WaterReading } from '../../../makers/land/waters/face';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, PlaceAsked, Spot } from '../../../universe/address/faces';
import type { Vector3 } from '../../../core/math/vec';
import { watersFault } from '../../waters/face';
import type { Design } from './index';

// source: ESTIMATE, a light air of 1 m/s, as the steam of cloud/land-kinds leans; the designs keep no weather of their own
const LIGHT_AIR_MS = 1;

export async function designWaters(asked: PlaceAsked, design: Design, body: string | undefined): Promise<Answer<Waters>> {
  const sphere = design.scene.spheres.find(({ id }) => id === body);
  const site = sphere?.land && siteOf(sphere.land.made);
  const place = site && recordedSite(site.site, PAINT_UM), standing = place?.standing, planet = sphere?.planet;
  if (!standing || !planet) return failed({ kind: 'nothing-there', address: asked.address, what: 'standing water in this design' });
  const { radiusM } = sphere;
  const at = (direction: Vector3) => place.flat(direction);
  const opened = openWaters({
    seed: sphere.land!.seed, radiusM, gravityMS2: planet.gravity, ageGyr: planet.age, dayS: Math.abs(planet.day), tiltRad: planet.tilt,
    waterShare: planet.water, warmthK: planet.warmth, pressurePa: planet.pressure, airMolarMassKgMol: molar(planet.gases), gases: planet.gases,
    haze: planet.haze, hazeKind: planet.hazeKind,
    bedHeightM(direction, cellM = 1) {
      const [x, y, here] = at(direction);
      return here ? standing.bedM(x, y, cellM) : 0;
    },
    climateAt: () => ({ warmthK: planet.warmth, windEastMS: LIGHT_AIR_MS, windNorthMS: 0, rainMYr: 0.5, currentWarmingK: 0, inlandShare: 1 }),
    closedBasinAt(direction) {
      const [x, y, here] = at(direction), levelM = here ? standing.levelM(x, y) : undefined;
      return levelM === undefined ? undefined : { closed: true, levelM, salty: false, spring: standing.spring };
    },
  });
  if (!opened.ok) return failed(watersFault(opened.error));
  const read = ({ direction, cellM, heightM = 0 }: Spot): Answer<WaterReading> => {
    const sample = opened.value.at({ dir: direction, footprintM: cellM, subSurfaceDepthM: Math.max(0, -heightM) }, asked.moment);
    return sample.ok ? sample : failed(watersFault(sample.error));
  };
  let ashore: WaterReading | undefined;
  return succeeded({ at(spot) {
    const [x, y, here] = at(spot.direction);
    if (here && standing.levelM(x, y) !== undefined) return read(spot);
    if (!ashore) {
      const first = read(spot);
      if (!first.ok) return first;
      ashore = first.value;
    }
    // source: the design has one climate, so dry places differ only in their bed; the water under the bank stands level with the pool
    const dry: WaterReading = Object.create(ashore, {
      bedHeightM: { get: () => here ? standing.bedM(x, y, spot.cellM) : 0 },
      stillLevelM: { value: standing.tableM ?? ashore.stillLevelM },
    });
    return succeeded(dry);
  } });
}
