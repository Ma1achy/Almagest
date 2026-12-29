import { CELLS, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { len } from '../../../../../makers/land/terrain/noise';
import { exitanceWm2 } from '../../../../../core/physics/light/stellar';
import { DEFAULT_DEPTH_BAR, gasAt } from '../../giants/profile';
import { plateNode, plateVelocityMmYr } from '../../../../../makers/land/planet-sites/living/crust';
import { readAt } from '../../../../../makers/land/planet-sites/living/globe';
import { wet } from '../../../../../makers/land/planet-sites/wet';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';
import { growing, type IncisedSheet, type LivingSheet } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { sortOf } from '../../../../../makers/land/planet-sites/made/index';
import { steep } from '../page/index';
import { dryRockWarmthK, madeMatter } from '../made/matter';
import { gatherFor, listOf, matter, sheet, type Matter, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { biomeIndexAt, craterAgeAt, iceShareAt, lifeIndexAt, volcanicHeatAt, waterDepthAt } from './surface-fields';
import type { PageJob } from '../page/work';

export interface Patch {
  missing?: string;
  heightM: Float64Array;
  lowM: number;
  highM: number;
  names: readonly string[];
  shares: Float32Array;
  waters: Float32Array;
  slope?: Float32Array;
  warmthK?: Float32Array;
  rainMYear?: Float32Array;
  craterAge?: Float32Array;
  plate?: Uint8Array;
  plateCount?: number;
  plateSpeedMmYr?: Float32Array;
  plateVelMmYr?: Float32Array;
  floorAgeMyr?: Float32Array;
  volcanicHeatWm2?: Float32Array;
  waterDepthM?: Float32Array;
  riverFlowM3S?: Float32Array;
  ice?: Float32Array;
  soil?: Float32Array;
  damp?: Float32Array;
  pebbles?: Float32Array;
  biome?: Uint8Array;
  life?: Uint8Array;
  depthBar?: number;
  bands?: Float32Array;
  windMS?: Float32Array;
  windVecMS?: Float32Array;
  cloudHeightKm?: Float32Array;
}

export function sampleGasPatch(
  planet: Planet,
  _radiusM: number,
  { face, level, i, j }: Pick<PageJob, 'face' | 'level' | 'i' | 'j'>,
  side: number,
  depthBar = DEFAULT_DEPTH_BAR,
): Patch {
  const count = (side + 1) ** 2;
  const heightM = new Float64Array(count);
  const bands = new Float32Array(count);
  const windMS = new Float32Array(count);
  const windVecMS = new Float32Array(count * 3);
  const warmthK = new Float32Array(count);
  const cloudHeightKm = new Float32Array(count);
  let actualDepth = depthBar;
  for (let y = 0, n = 0; y <= side; y++) for (let x = 0; x <= side; x++, n++) {
    const a = i * CELLS + x * CELLS / side, b = j * CELLS + y * CELLS / side;
    const up = direction(face, nodeAt(level, a), nodeAt(level, b));
    const g = gasAt(planet, up, depthBar);
    actualDepth = g.depthBar;
    bands[n] = g.bands;
    windMS[n] = g.windEastMS;
    windVecMS[3 * n] = g.windVecMS[0];
    windVecMS[3 * n + 1] = g.windVecMS[1];
    windVecMS[3 * n + 2] = g.windVecMS[2];
    warmthK[n] = g.warmthK;
    cloudHeightKm[n] = g.cloudHeightKm;
  }
  return {
    heightM, lowM: 0, highM: 0, names: [], shares: new Float32Array(0), waters: new Float32Array(count),
    depthBar: actualDepth, bands, windMS, windVecMS, warmthK, cloudHeightKm,
  };
}

export function samplePatch(w: World, { face, level, i, j }: Pick<PageJob, 'face' | 'level' | 'i' | 'j'> & Partial<PageJob>, side: number): Patch {
  if (w.planet?.giant) return sampleGasPatch(w.planet, w.radiusM, { face, level, i, j }, side);
  const count = (side + 1) ** 2, texel = texelM(w.radiusM, level) * CELLS / side;
  const heightM = new Float64Array(count), names = listOf(w);
  const shares = new Float32Array(count * names.length);
  const waters = new Float32Array(count);
  const slope = new Float32Array(count);
  const soilArr = new Float32Array(count), damp = new Float32Array(count), pebbles = new Float32Array(count);
  const biome = new Uint8Array(count);
  const life = new Uint8Array(count);
  const living = w.living, planet = living?.planet, globe = living?.globe, crust = globe?.crust;
  const isWet = !!planet && wet(planet);
  const isMadeLava = !!w.made && (['lava', 'io', 'magma'].includes(String(sortOf(w.made.kind))));
  const isMadeIce = !!w.made && sortOf(w.made.kind) === 'ice';
  const hasCraters = !living && (!w.made || !!w.made.old.craters);
  const hasVolcanic = !!crust || isMadeLava || (!living && !w.made && w.inside.shields.length > 0);
  const hasIce = isMadeIce || (!!planet && (isWet || planet.warmth < 275));

  const warmthK = new Float32Array(count);
  const rainMYear = isWet ? new Float32Array(count) : undefined;
  const craterAge = hasCraters ? new Float32Array(count) : undefined;
  const plate = crust ? new Uint8Array(count) : undefined;
  const plateSpeedMmYr = crust ? new Float32Array(count) : undefined;
  const plateVelMmYr = crust ? new Float32Array(count * 3) : undefined;
  const floorAgeMyr = crust ? new Float32Array(count) : undefined;
  const volcanicHeatWm2 = hasVolcanic ? new Float32Array(count) : undefined;
  const waterDepthM = isWet || w.skins?.length ? new Float32Array(count) : undefined;
  const riverFlowM3S = isWet && globe!.rivers.length > 0 ? new Float32Array(count) : undefined;
  const ice = hasIce ? new Float32Array(count) : undefined;
  const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
  let lowM = Infinity, highM = -Infinity;
  gatherFor(w, face, level, i * CELLS - 1, j * CELLS - 1, CELLS + 2);
  for (let y = 0, n = 0; y <= side; y++) for (let x = 0; x <= side; x++, n++) {
    const a = i * CELLS + x * CELLS / side, b = j * CELLS + y * CELLS / side;
    const up = direction(face, nodeAt(level, a), nodeAt(level, b));
    const page = sheet(w, face, level, a - 1, b - 1, 3, 3);
    const rise = steep(w, face, level, page, 1, 1);
    const tan = len(rise);
    const h = heightM[n] = page.h[4]!;
    slope[n] = tan;
    lowM = Math.min(lowM, h);
    highM = Math.max(highM, h);
    let T: number, R = 0, wood = 0, grass = 0, lavaShare = 0, wDepth = 0;
    let ch: Float64Array | undefined;
    let chOff = 0;

    if (w.made) {
      ({ warmthK: T, lavaShare, ch, chOff } = madeMatter(w, w.made, page, up, h, tan, texel, names, soil));
    } else {
      matter(w, up, page, 4, rise, texel, soil);
      waters[n] = soil.water ?? 0;
      if (living) {
        const climate = growing(living, up, page as LivingSheet, 4, rise, texel);
        T = climate.T;
        R = climate.R;
        wood = climate.wood;
        grass = climate.grass;
        if (rainMYear) rainMYear[n] = R;
        if (waterDepthM) waterDepthM[n] = wDepth = waterDepthAt(h, (page as LivingSheet).water[4]!);
        if (riverFlowM3S) riverFlowM3S[n] = (page as IncisedSheet).flowM3S[4]!;
      } else T = dryRockWarmthK(up);
    }
    shares.set(soil.share, n * names.length);

    if (page.skin && waterDepthM) waterDepthM[n] = wDepth = page.skin.depthM[4]!;
    warmthK[n] = T;
    soilArr[n] = soil.loose;
    pebbles[n] = soil.cover[3];
    damp[n] = soil.wet ?? 0;
    if (craterAge) craterAge[n] = craterAgeAt(w, page, 4, ch, chOff) ?? 0;
    if (crust && plate && plateSpeedMmYr && plateVelMmYr && floorAgeMyr) {
      const idx = plateNode(crust.n, up);
      plate[n] = crust.plate[idx]!;
      const vel: Vector3 = plateVelocityMmYr(crust, w.radiusM, up);
      plateSpeedMmYr[n] = Math.hypot(vel[0], vel[1], vel[2]);
      plateVelMmYr[3 * n] = vel[0];
      plateVelMmYr[3 * n + 1] = vel[1];
      plateVelMmYr[3 * n + 2] = vel[2];
      floorAgeMyr[n] = crust.floorAge[idx]! >= 0 ? readAt(crust.floorAge, crust.n, up) : NaN;
    }
    if (volcanicHeatWm2) {
      volcanicHeatWm2[n] = volcanicHeatAt(w, up, ch, chOff) ?? (isMadeLava ? exitanceWm2(T) : 0);
    }
    const iceHere = iceShareAt(w, soil, ch, chOff) ?? 0;
    if (ice) ice[n] = iceHere;
    biome[n] = biomeIndexAt(w, h, T, wDepth, iceHere, wood, grass, soil.loose, lavaShare);
    life[n] = lifeIndexAt(planet, up, T, wDepth, R, wood, grass);
  }

  return {
    heightM, lowM, highM, names, shares, waters, slope, warmthK, rainMYear,
    craterAge, plate, ...(crust ? { plateCount: crust.plates.length / 8 } : {}),
    plateSpeedMmYr, plateVelMmYr, floorAgeMyr, volcanicHeatWm2,
    waterDepthM, riverFlowM3S, ice, soil: soilArr, damp, pebbles, biome, life,
  };
}
