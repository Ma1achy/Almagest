import { byName } from '../../../../../../core/random/chain';
import { clamp, hash2D, noise2D, smooth, type Region } from '../region';
import { glacierSampler, type Ice } from './glacier';
import { opening } from './strain';
import type { Burial } from './strata';

export interface FrozenLayer {
  distanceM: number;
  depthM: number;
  snowM: number;
  debris: number;
  bubbleFraction: number;
}

export type FrozenColumn = (heightM: number) => FrozenLayer;
export type FrozenSection = (eastM: number, northM: number, footprintM?: number) => FrozenColumn;

export interface GlacierLoad extends Burial {
  readonly freshSnowM: number;
  readonly meltWaterM: number;
}

// source: terrain/landforms/water/view.ts cracks and streak, transverse bend, taper and runnel scales in metres.
export function glacierSection(region: Region, ice: Ice, address: string, load: GlacierLoad): FrozenSection {
  const { dx, n } = region;
  const seed = byName(region.seed, 'land', address);
  const at = glacierSampler(n, dx);
  const strain = new Map<number, ReturnType<typeof opening>>();
  function fracture(i: number) {
    let value = strain.get(i);
    if (!value) {
      value = opening(ice, i, n, dx, region.g, load.temperatureK);
      strain.set(i, value);
    }
    return value;
  }
  return (x, y, footprintM = 0) => {
    const bedM = at(region.rock, x, y);
    const heightM = at(region.ice, x, y);
    const snow = region.cover.snow;
    const snowShare = snow ? at(snow, x, y) : 0;
    const snowM = snowShare * load.freshSnowM;
    const exposed = (1 - snowShare) * smooth(0.6, 0.25, footprintM);
    const rubble = at(ice.rub, x, y);
    const eastM = x - n * dx / 2, northM = y - n * dx / 2;
    const along = eastM * at(ice.sx, x, y) + northM * at(ice.sy, x, y);
    const across = northM * at(ice.sx, x, y) - eastM * at(ice.sy, x, y);
    const runnel = smooth(0.16, 0.02, Math.abs(noise2D(along / 34, across / 2.6, seed ^ 647)));
    const meltM = Math.min(0.55, load.meltWaterM) * runnel;
    const high = noise2D(x / 3.1, y / 3.1, seed ^ 645);
    const fine = noise2D(x / 0.9, y / 0.9, seed ^ 646);
    const reliefM = 0.42 * (0.7 - Math.abs(high) * 1.5) + 0.13 * (0.6 - Math.abs(fine) * 1.3);
    const topM = bedM + heightM + exposed * (reliefM - meltM);
    const slot: { distanceM: number; widthM: number; depthM: number }[] = [];
    const cellM = 30;
    const ix = Math.floor(x / cellM), iy = Math.floor(y / cellM);
    for (let j = iy - 3; j <= iy + 3; j++) for (let i = ix - 3; i <= ix + 3; i++) {
      const word = hash2D(i, j, seed);
      const cx = (i + (word & 255) / 255) * cellM;
      const cy = (j + ((word >>> 8) & 255) / 255) * cellM;
      const a = Math.round(cx / dx), b = Math.round(cy / dx);
      if (a <= 0 || b <= 0 || a >= n - 1 || b >= n - 1) continue;
      const index = a + b * n;
      const crack = fracture(index);
      if (crack.depthM <= 0 || (word >>> 16) / 65536 >= (cellM / crack.spacingM) ** 2) continue;
      const u = Math.cos(crack.normalRad), v = Math.sin(crack.normalRad);
      const crossM = (y - cy) * u - (x - cx) * v;
      const t = crossM / crack.spacingM;
      if (Math.abs(t) >= 1) continue;
      const distanceM = Math.abs((x - cx) * u + (y - cy) * v + 0.10 * crack.spacingM * t * t
        - 0.9 * noise2D(crossM / 9, word & 63, seed ^ 9));
      // source: integrated longitudinal strain over the transit of one spacing, capped by the 3.6 m primary half-width in view.ts.
      const transitYears = Math.min(load.ageYears, crack.spacingM / Math.max(ice.u[index]!, Number.EPSILON));
      const widthM = Math.min(3.6, 0.5 * crack.extensionPerYear * transitYears * crack.spacingM) * (1 - t * t);
      if (widthM > 0) slot.push({ distanceM, widthM, depthM: crack.depthM });
    }
    return z => {
      const depthM = topM - z;
      let distanceM = Math.max(-depthM - snowM, bedM - z);
      let lipM = -Infinity;
      for (const c of slot) {
        const gapM = c.widthM * clamp(1 - depthM / c.depthM, 0, 1) ** (2 / 3) - c.distanceM;
        distanceM = Math.max(distanceM, Math.min(gapM, c.depthM - depthM));
        lipM = Math.max(lipM, c.widthM - c.distanceM);
      }
      // source: ESTIMATE, snow advancing from either lip by up to one local snow depth, 0 to freshSnowM.
      if (heightM <= 0) distanceM = Math.max(Math.abs(bedM - z), footprintM, Number.EPSILON);
      else if (snowM > 0 && lipM > 0) distanceM = Math.min(distanceM, Math.max(-depthM - snowM, depthM, lipM - snowM));
      const annualM = load.accumulationWaterMPerYear * 1000 / load.snowDensityKgM3;
      const annual = annualM > 0 ? Math.max(0, depthM / annualM) : 0;
      const debris = rubble * (annual - Math.floor(annual));
      return { distanceM, depthM, snowM, debris, bubbleFraction: 0 };
    };
  };
}
