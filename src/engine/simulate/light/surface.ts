import { validLampTile } from '../../../makers/shared/light/tree';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { TileAt } from '../../../universe/address/place-key';
import { cellMiddle } from '../../run/things/place';
import { cubeCellAreaM2 } from '../../../makers/life/biospheres/fields';
import { SPECTRA, type Material } from '../../../makers/land/surfaces/materials';
import { groundEmitter, livingBodyEmitter, seaEmitter, type EmitterRecord } from '../../../makers/shared/light/adapters/emit';
import type { Vec3 } from '../../../makers/shared/light/records';
import { atPlace } from '../../run/fields/addressed';

export interface LightPatch {
  readonly spot: Spot;
  readonly figureRadiusM: number;
  readonly normal: Vec3;
  readonly record: EmitterRecord;
}

// source: Rock identifications in makers/land/minerals/profile/blueprints.ts and reflectance spectra in makers/land/surfaces/materials.ts.
const minerals: Readonly<Partial<Record<string, Material>>> = {
  'oceanic-basalt': 'basalt', 'continental-granite': 'granite', 'old-basalt': 'basalt', 'young-basalt': 'basalt',
  'volcanic-plain': 'basalt', 'mare-low-ti': 'mare', 'mare-high-ti': 'mare', 'evaporite-basin': 'salt',
  'polar-ice': 'blueIce', 'silicate-lava': 'lavaRock', 'carbonate-rock': 'limestone',
  // source: ESTIMATE, clastic beds are sandstone and shale, and most of them by volume is shale
  'clastic-sediment': 'shale',
};

export async function surfaceLight(take: Take, world: PlaceAsked, tile: TileAt, address: string, canopy: boolean): Promise<Answer<LightPatch>> {
  const { face, level, i, j } = tile;
  if (!validLampTile(tile))
    return failed({ kind: 'outside-law', law: 'Light', says: 'Give a cube face and a tile within its level.' });
  const ground = await atPlace(take, 'ground', world);
  if (!ground.ok) return ground;
  const { radiusM } = ground.value;
  const { dir } = cellMiddle({ frame: world.address, level, at: [face, i, j] }, radiusM);
  const areaM2 = cubeCellAreaM2(tile, radiusM);
  if (!(areaM2 > 0)) return failed({ kind: 'outside-law', law: 'Light', says: 'Give a surface cell with measurable area.' });
  const spot: Spot = { direction: [...dir], cellM: Math.sqrt(areaM2) };
  const soil = ground.value.at(spot);
  if (!soil.ok) return soil;
  const { reliefM: heightM, figureRiseM, rockId, normal } = soil.value, figureRadiusM = radiusM + figureRiseM;
  if (!canopy) {
    const waters = await atPlace(take, 'waters', world);
    if (!waters.ok) return waters;
    const water = waters.value.at(spot);
    if (!water.ok) return water;
    if (water.value.surfacePresent) {
      const { liquid, depthM, warmthK, saltGKg, surfaceLevelM, iceCoverShare } = water.value;
      if (!liquid || liquid === 'ammonia-water' || iceCoverShare > 0)
        return failed({ kind: 'part-not-in-yet', what: 'surface spectrum for the liquid and ice at ' + address });
      return succeeded({
        spot: { ...spot, heightM: surfaceLevelM },
        figureRadiusM,
        normal: spot.direction,
        record: seaEmitter({
          address,
          areaM2,
          depthM,
          temperatureK: warmthK,
          liquid: liquid === 'brine' ? 'water' : liquid,
          salinityPsu: saltGKg,
          normal: spot.direction,
        }),
      });
    }
  }
  const weather = await atPlace(take, 'weather', world);
  if (!weather.ok) return weather;
  const air = weather.value.at({ ...spot, heightM });
  if (!air.ok) return air;
  const temperatureK = air.value.surfaceTemperatureK;
  if (canopy) {
    const life = await atPlace(take, 'life', world);
    if (!life.ok) return life;
    const web = life.value.web(spot);
    if (!web.ok) return web;
    const cover = web.value.cover;
    if (!(cover.share > 0)) return failed({ kind: 'nothing-there', address, what: 'canopy' });
    return succeeded({
      spot: { ...spot, heightM: heightM + cover.heightM },
      figureRadiusM,
      normal,
      record: livingBodyEmitter({
        organism: 'plant-canopy',
        temperatureK,
        address,
        areaM2: areaM2 * cover.share,
        normal,
      }),
    });
  }
  const material = Object.hasOwn(SPECTRA, rockId) ? rockId as Material : Object.hasOwn(minerals, rockId) && minerals[rockId];
  if (!material) return failed({ kind: 'part-not-in-yet', what: 'reflectance spectrum for ' + rockId });
  return succeeded({
    spot: { ...spot, heightM },
    figureRadiusM,
    normal,
    record: groundEmitter({ address, areaM2, material, temperatureK, normal }),
  });
}
