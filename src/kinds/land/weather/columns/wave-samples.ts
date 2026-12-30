import { CELLS } from '../../../../core/math/geometry/cube';
import { cross, unit } from '../../../../core/math/vec';
import { BoundedMap } from '../../../../core/memory/cache';
import { succeeded } from '../../../../core/result';
import type { Weather } from '../../../../makers/land/weather/gives';
import { eastNorthToTangent } from '../../../../makers/land/weather/math';
import type { CloudLayer } from '../../../../makers/land/weather/sky/cloud-kinds';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { weatherSurfaceM } from '../../../../makers/shared/particles/cover';
import type { Answer, Spot } from '../../../../universe/address/faces';
import { tileForDirection, tileSpot } from '../../../../universe/address/tile-spot';
import { VT_INTERIOR } from '../../../../universe/web/lattice';
import { overRelief } from './relief';

export function sampledRelief(weather: Weather): typeof overRelief {
  const patches = new BoundedMap<string, Answer<readonly CloudLayer[]>>(VT_INTERIOR);
  return (air: WeatherSample, spot: Spot, waters, surfaceM) => {
    const { sky, radiusM } = air;
    const wave = sky.sheets.find(sheet => sheet.grains)?.grains;
    if (!wave || !waters) return overRelief(air, spot, waters, surfaceM);
    const tile = tileForDirection(spot.direction, radiusM, wave.stepM / CELLS);
    const key = [tile.face, tile.level, tile.i, tile.j].join('/');
    const patch = patches.getOrMake(key, () => {
      const centre = tileSpot(tile, radiusM);
      if (!centre.ok) return centre;
      const site = centre.value;
      const sample = weather.at({ ...site, heightM: 0 }, 'sustained');
      if (!sample.ok) return sample;
      const water = waters.at(site);
      if (!water.ok) return water;
      const heightM = weatherSurfaceM(water.value);
      const local = overRelief(sample.value, site, waters, heightM, weather);
      if (!local.ok) return local;
      const layers: CloudLayer[] = [];
      for (const sheet of local.value.sky.sheets) {
        if (!sheet.grains) continue;
        const { eastMS, northMS } = sheet.grains.crest;
        const along = unit(eastNorthToTangent(site.direction, eastMS, northMS));
        const frame = { along, across: cross(site.direction, along), surfaceM: radiusM + heightM };
        layers.push({ ...sheet, grains: { ...sheet.grains, frame } });
      }
      return succeeded(layers);
    });
    if (!patch.ok) return patch;
    const sheets = sky.sheets.filter(sheet => !sheet.grains);
    const local = overRelief({ ...air, sky: { ...sky, sheets } }, spot, waters, surfaceM);
    if (!local.ok) return local;
    const shifted = patch.value.map(sheet => {
      const offsetM = sheet.grains!.frame!.surfaceM - (radiusM + surfaceM);
      return { ...sheet, baseM: sheet.baseM + offsetM, topM: sheet.topM + offsetM };
    });
    return succeeded({ ...air, sky: { ...local.value.sky, sheets: [...local.value.sky.sheets, ...shifted] } });
  };
}
