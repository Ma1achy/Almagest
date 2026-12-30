import { byName } from '../../../../../../core/random/chain';
import type { IceReading } from '../../../../waters/sea/ice';
import { hash2D, noise2D, smooth, type Region } from '../region';
import { cracks } from './frozen';
import { glacierSampler } from './glacier';
import type { FrozenSection } from './section';

export interface IceCover {
  readonly waterLevelM: number;
  readonly gapM: number;
  readonly refrozenM: number;
  readonly snowM: number;
  readonly bubbleFraction: number;
  readonly columnRadiusM: number;
  readonly columnSpacingM: number;
}

// source: dive/floor.rs roof, lid variation at 14 and 3 metres, pressure ridges at 19 m. Regional iceFront supplies broken pieces.
export function floatingSection(region: Region, reading: IceReading, address: string, cover: IceCover): FrozenSection {
  if (reading.thicknessM <= 0 || reading.coverShare <= 0) {
    return () => z => ({ distanceM: Math.abs(z - cover.waterLevelM) + region.dx, depthM: 0, snowM: 0, debris: 0, bubbleFraction: 0 });
  }
  const seed = byName(region.seed, 'land', address);
  const at = glacierSampler(region.n, region.dx);
  const seams = cracks(region.n, region.dx, 13, seed);
  return (x, y, footprintM = 0) => {
    const seamM = at(seams.d, x, y);
    const ridge = smooth(0.16, 0, Math.abs(noise2D(x / 19, y / 19, seed ^ 2)));
    const drift = region.cover.snow;
    const seam = smooth(cover.gapM / 2, 0, seamM);
    const snowM = !drift ? 0 : (1 - seam) * cover.snowM * at(drift, x, y);
    const baseM = reading.thicknessM;
    const lidM = baseM * (1 + 0.55 * noise2D(x / 14, y / 14, seed))
      + 0.16 * Math.min(baseM, 1.5) * noise2D(x / 3, y / 3, seed ^ 1);
    const brashM = region.cover.ice ? Math.max(0, at(region.ice, x, y) + at(region.rock, x, y) - cover.waterLevelM) : 0;
    let reliefM = 0;
    if (footprintM < 0.2) reliefM = 0.05 * noise2D(x / 0.6, y / 0.6, seed ^ 4);
    if (footprintM < 0.05) {
      reliefM += 0.012 * noise2D(x / 0.13, y / 0.13, seed ^ 6);
      reliefM += 0.004 * noise2D(x / 0.035, y / 0.035, seed ^ 7) * smooth(0.03, 0.008, footprintM);
    }
    const slabM = lidM + ridge * brashM + reliefM;
    const thicknessM = Math.max(0, slabM - seam * Math.max(0, slabM - cover.refrozenM));
    const topM = cover.waterLevelM + reading.freeboardM * thicknessM / baseM;
    const radiusM = cover.columnRadiusM;
    const periodM = cover.columnSpacingM;
    let bubbleFraction = 0;
    if (radiusM > 0 && periodM >= 2 * radiusM) {
      const i = Math.floor(x / periodM), j = Math.floor(y / periodM);
      const word = hash2D(i, j, seed);
      const rangeM = periodM - 2 * radiusM;
      const dx = x - i * periodM - radiusM - rangeM * ((word & 65535) / 65536);
      const dy = y - j * periodM - radiusM - rangeM * ((word >>> 16) / 65536);
      if (Math.hypot(dx, dy) < radiusM) bubbleFraction = cover.bubbleFraction * (1 - seam);
    }
    return z => {
      const depthM = topM - z;
      const distanceM = 0.7 * Math.max(-depthM - snowM, depthM - thicknessM);
      return { distanceM, depthM, snowM, debris: 0, bubbleFraction };
    };
  };
}
