import { failed, succeeded } from '../../../core/result';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { molar } from '../../../makers/land/planet-sites/living/record';
import { siteOf } from '../../../makers/land/planet-sites/site-place';
import { recordedSite } from '../../../makers/land/terrain/site';
import { openWaters, type SpringWater, type WaterReading } from '../../../makers/land/waters/face';
import type { SwellTrain } from '../../../makers/land/waters/light/spectrum';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, PlaceAsked, Spot } from '../../../universe/address/faces';
import type { Vector3 } from '../../../core/math/vec';
import { watersFault } from '../../waters/face';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { imaginedWater, type PlacedWater } from './imagined-waters';
import type { Design } from './index';

// source: ESTIMATE, a light air of 1 m/s, as the steam of cloud/land-kinds leans; the designs keep no weather of their own
const LIGHT_AIR_MS = 1;

interface WaterOfDesign extends PlacedWater { readonly spring?: SpringWater; readonly tableM?: number; readonly reachM?: number | undefined; readonly swells?: readonly SwellTrain[] | undefined }

function standingWater({ land }: Sphere): WaterOfDesign | undefined {
  const site = land && siteOf(land.made), place = site && recordedSite(site.site, PAINT_UM), standing = place?.standing;
  if (!place || !standing) return;
  return { level: 'pool', spring: standing.spring, windMS: standing.windMS, reachM: standing.reachM, swells: standing.swells, tableM: standing.tableM,
    bedM(direction, cellM) { const [x, y, here] = place.flat(direction); return here ? standing.bedM(x, y, cellM) : 0; },
    levelM(direction) { const [x, y, here] = place.flat(direction); return here ? standing.levelM(x, y) : undefined; } };
}

export async function designWaters(asked: PlaceAsked, design: Design, body: string | undefined): Promise<Answer<Waters>> {
  const sphere = design.scene.spheres.find(({ id }) => id === body);
  const planet = sphere?.planet, water: WaterOfDesign | undefined = sphere && (imaginedWater(sphere) ?? standingWater(sphere));
  if (!sphere || !water || !planet) return failed({ kind: 'nothing-there', address: asked.address, what: 'standing water in this design' });
  const { radiusM } = sphere, { matter, bedM, levelM, windMS = [0, 0] } = water;
  const [windEastMS, windNorthMS] = Math.hypot(...windMS) > LIGHT_AIR_MS ? windMS : [LIGHT_AIR_MS, 0];
  const opened = openWaters({
    seed: sphere.land!.seed, radiusM, gravityMS2: planet.gravity, ageGyr: planet.age, dayS: Math.abs(planet.day), tiltRad: planet.tilt,
    waterShare: planet.water, warmthK: planet.warmth, pressurePa: planet.pressure, airMolarMassKgMol: molar(planet.gases), gases: planet.gases,
    haze: planet.haze, hazeKind: planet.hazeKind, matter,
    bedHeightM: (direction, cellM = 1) => bedM(direction, cellM),
    climateAt: () => ({ warmthK: planet.warmth, windEastMS, windNorthMS, rainMYr: 0.5, currentWarmingK: 0, inlandShare: 1 }),
    ...water.level === 'pool' && { closedBasinAt(direction: Vector3) {
      const surfaceM = levelM(direction, 1);
      return surfaceM === undefined ? undefined : { closed: true, levelM: surfaceM, salty: false, spring: water.spring, ...water.reachM !== undefined && { reachM: water.reachM }, ...water.swells && { swells: water.swells } };
    } },
  });
  if (!opened.ok) return failed(watersFault(opened.error));
  const read = ({ direction, cellM, heightM = 0 }: Spot): Answer<WaterReading> => {
    const sample = opened.value.at({ dir: direction, footprintM: cellM, subSurfaceDepthM: Math.max(0, -heightM) }, asked.moment);
    return sample.ok ? sample : failed(watersFault(sample.error));
  };
  let ashore: WaterReading | undefined;
  return succeeded({ at(spot) {
    if (levelM(spot.direction, spot.cellM) !== undefined) return read(spot);
    if (!ashore) {
      const first = read(spot);
      if (!first.ok) return first;
      ashore = first.value;
    }
    // source: the design has one climate, so dry places differ only in their bed; the water under the bank stands level with the pool
    const dry: WaterReading = Object.create(ashore, {
      bedHeightM: { get: () => bedM(spot.direction, spot.cellM) },
      stillLevelM: { value: water.tableM ?? ashore.stillLevelM },
    });
    return succeeded(dry);
  } });
}
