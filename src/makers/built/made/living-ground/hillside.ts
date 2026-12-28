// source: cloud/buildings 18d744f11 living-ground/sites.ts
import { reliefSite } from '../../../life/alien/living-ground/sites';
import { keep } from '../../../life/flora/places/keep';
import { Rand, smooth, unit, type Vector3 } from '../../../land/terrain-processes/planet-surfaces/core';
import { landOf } from '../../../land/terrain-processes/planet-surfaces/relief/height';
import { WORLDS, prepare } from '../../../land/terrain-processes/planet-surfaces/worlds';
import { ground, type Ground } from '../../../land/terrain-processes/relief/sample';
import type { Land } from '../../../land/terrain-processes/relief/surface';
import { eastNorth, lonlat } from '../planet-wind/flow';

function offset(direction: Vector3, east: Vector3, north: Vector3, xM: number, yM: number, radiusM: number) {
  const axis = (i: number) => direction[i]! + (east[i]! * xM + north[i]! * yM) / radiusM;
  return unit([axis(0), axis(1), axis(2)]);
}

function siteOn(land: Land) {
  const random = new Rand(8), radiusM = land.s.R;
  const climate = { base: 0, ksn: 0, strain: 0, along: 0, run: 1, T: 288, crystal: 0, arid: 0 };
  let direction = lonlat(0, 0), best = -1;
  for (let i = 0; i < 6000; i++) {
    const candidate = random.dir();
    if (Math.abs(candidate[2]) < 0.45 || Math.abs(candidate[2]) > 0.85) continue;
    const heightM = land.globe.height(candidate);
    if (heightM < 150 || heightM > 900) continue;
    land.s.at(candidate, climate);
    const temperatureC = climate.T - 273.15 - 0.0065 * heightM;
    let score = Math.exp(-(((temperatureC - 8) / 3) ** 2)) * smooth(0.45, 0.9, climate.run)
      * smooth(0.2, 0.05, climate.arid) * Math.exp(-(((climate.ksn - 95) / 45) ** 2));
    if (score < 0.05 || score < best * 0.6) continue;
    const [east, north] = eastNorth(candidate);
    let lowM = Infinity, highM = -Infinity;
    for (let k = 0; k < 10; k++) {
      const column = (i: number) => candidate[i]! + (east[i]! * Math.cos(k * 0.63) + north[i]! * Math.sin(k * 0.63)) * 9000 / radiusM;
      const altitudeM = land.globe.height(unit([column(0), column(1), column(2)]));
      lowM = Math.min(lowM, altitudeM);
      highM = Math.max(highM, altitudeM);
    }
    score *= smooth(60, 420, highM - lowM) * smooth(1800, 900, highM - lowM) * (lowM > 20 ? 1 : 0);
    if (score > best) {
      direction = candidate;
      best = score;
    }
  }
  land.s.at(direction, climate);
  return { direction, climate };
}

export function hillside(seed: number) {
  return keep('hillside/' + seed, () => {
    const land = landOf(prepare({ ...WORLDS.earth, seed }));
    const { direction, climate } = siteOn(land);
    const [east, north] = eastNorth(direction);
    return reliefSite(seed, climate, (_, cellM, side) => {
      const sample: Ground = { h: 0, A: 0, water: 0, arm: 0, ice: 0, fresh: 0, Aw: 0, broad: 0, dx: 0, slope: 0, g: [0, 0, 0] };
      const heightM = new Float32Array(side * side), area = new Float32Array(side * side), water = new Float32Array(side * side);
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
        const xM = (i - (side - 1) / 2) * cellM, yM = (j - (side - 1) / 2) * cellM;
        ground(land, offset(direction, east, north, xM, yM, land.s.R), cellM * 0.9, sample);
        const index = j * side + i;
        heightM[index] = sample.h;
        area[index] = sample.A;
        water[index] = sample.water;
      }
      return [heightM, area, water];
    });
  });
}
