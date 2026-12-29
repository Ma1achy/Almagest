import { CELLS, direction, nodeAt, texelM } from '../../../core/cube';
import type { V3 } from '../../../core/sunlight';
import { len, sat, scale } from '../../../makers/land/noise';
import { C } from '../../../makers/land/planet-surfaces/height.ts';
import { STEFAN } from '../../../universe/systems/record';
import { DEFAULT_DEPTH_BAR, gasAt } from '../giants/profile';
import { plateNode, plateVelocityMmYr } from '../living/crust';
import { readAt } from '../living/globe';
import { wet, type Planet } from '../living/record';
import { growing, type LivingSheet } from '../living/relief';
import { BRIGHT, onOld, painted, sortOf, type MadeSheet } from './made';
import { steep } from './page';
import { listOf, matter, sheet, type Matter, type World } from './relief';
import {
  biomeIndexAt, craterAgeAt, iceShareAt, lifeIndexAt, madeWarmthK,
  riverFlowAt, volcanicHeatAt, waterDepthAt,
} from './surface-fields';
import type { PageJob } from './work';

export interface Patch {
  heightM: Float64Array;
  lowM: number;
  highM: number;
  names: readonly string[];
  shares: Float32Array;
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
    heightM, lowM: 0, highM: 0, names: [], shares: new Float32Array(0),
    depthBar: actualDepth, bands, windMS, windVecMS, warmthK, cloudHeightKm,
  };
}

export function samplePatch(w: World, { face, level, i, j }: Pick<PageJob, 'face' | 'level' | 'i' | 'j'> & Partial<PageJob>, side: number): Patch {
  if (w.planet?.giant) return sampleGasPatch(w.planet, w.radiusM, { face, level, i, j }, side);
  const count = (side + 1) ** 2, texel = texelM(w.radiusM, level) * CELLS / side;
  const heightM = new Float64Array(count), names = listOf(w);
  const shares = new Float32Array(count * names.length);
  const slope = new Float32Array(count);
  const soilArr = new Float32Array(count);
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
  const waterDepthM = isWet ? new Float32Array(count) : undefined;
  const riverFlowM3S = isWet && globe!.rivers.length > 0 ? new Float32Array(count) : undefined;
  const ice = hasIce ? new Float32Array(count) : undefined;

  const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
  const alb = w.made?.colour ? new Float64Array(Math.max(1, names.length - 1)) : undefined;
  let lowM = Infinity, highM = -Infinity;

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

    let T = 215, R = 0, wood = 0, grass = 0, lavaShare = 0, wDepth = 0;
    let ch: Float64Array | undefined;
    let chOff = 0;

    if (w.made) {
      if (w.made.colour && 'c' in page && !painted(w.made)) {
        const ms = page as MadeSheet;
        ch = ms.c;
        chOff = 4 * w.made.channels;
        alb!.fill(0);
        const dOld = onOld(up);
        const g = w.made.colour.ground(scale(dOld, w.radiusM + h), dOld, h, tan, ch.subarray(chOff, chOff + w.made.channels), texel, alb!);
        let dark = 1;
        for (let q = 0; q < names.length - 1; q++) {
          const v = Math.max(alb![q]!, 0) / BRIGHT;
          soil.share[q] = v;
          dark -= v;
        }
        soil.share[names.length - 1] = Math.max(dark, 0);
        soil.loose = sat(1 - Math.min(1, tan * 0.8 + (g.rough > 0.35 ? 0.3 : 0)));
        T = madeWarmthK(w.made, dOld, ch, chOff);
        if (isMadeLava) lavaShare = sat(ch[chOff + C.b]!);
      } else {
        const pWarm = (page as { warm?: Float32Array }).warm;
        const pSent = (page as { sent?: Float32Array }).sent;
        T = pWarm?.[4] ?? (isMadeLava ? 1200 : 200);
        lavaShare = isMadeLava ? sat((T - 700) / 900) : 0;
        soil.share.fill(0);
        if (pSent) {
          const r = sat(pSent[12]!), g = sat(pSent[13]!), bl = sat(pSent[14]!);
          const sum = r + g + bl || 1;
          soil.share[0] = (1 - lavaShare) * (r / sum);
          if (names.length > 1) soil.share[1] = (1 - lavaShare) * (g / sum);
          if (names.length > 2) soil.share[2] = (1 - lavaShare) * (bl / sum);
          if (names.length > 3) soil.share[3] = lavaShare;
        } else {
          soil.share[0] = 1;
        }
        soil.loose = sat(1 - Math.min(1, tan));
      }
      shares.set(soil.share, n * names.length);
    } else {
      matter(w, up, page, 4, rise, texel, soil);
      shares.set(soil.share, n * names.length);
      if (living) {
        const climate = growing(living, up, page as LivingSheet, 4, rise, texel);
        T = climate.T;
        R = climate.R;
        wood = climate.wood;
        grass = climate.grass;
        if (rainMYear) rainMYear[n] = R;
        if (waterDepthM) waterDepthM[n] = wDepth = waterDepthAt(h, (page as LivingSheet).water[4]!);
        if (riverFlowM3S) riverFlowM3S[n] = riverFlowAt(globe!, w.radiusM, up);
      } else {
        // source: radiative balance of dry cratered rock vs latitude
        const cosLat = Math.sqrt(Math.max(0, 1 - up[2] * up[2]));
        T = 150 + 100 * cosLat ** 0.5;
      }
    }

    warmthK[n] = T;
    soilArr[n] = soil.loose;
    if (craterAge) craterAge[n] = craterAgeAt(w, page, 4, ch, chOff) ?? 0;
    if (crust && plate && plateSpeedMmYr && plateVelMmYr && floorAgeMyr) {
      const idx = plateNode(crust.n, up);
      plate[n] = crust.plate[idx]!;
      const vel: V3 = plateVelocityMmYr(crust, w.radiusM, up);
      plateSpeedMmYr[n] = Math.hypot(vel[0], vel[1], vel[2]);
      plateVelMmYr[3 * n] = vel[0];
      plateVelMmYr[3 * n + 1] = vel[1];
      plateVelMmYr[3 * n + 2] = vel[2];
      floorAgeMyr[n] = crust.floorAge[idx]! >= 0 ? readAt(crust.floorAge, crust.n, up) : NaN;
    }
    if (volcanicHeatWm2) {
      volcanicHeatWm2[n] = volcanicHeatAt(w, up, ch, chOff) ?? (isMadeLava ? STEFAN * T ** 4 : 0);
    }
    const iceHere = iceShareAt(w, soil, ch, chOff) ?? 0;
    if (ice) ice[n] = iceHere;
    biome[n] = biomeIndexAt(w, h, T, wDepth, iceHere, wood, grass, soil.loose, lavaShare);
    life[n] = lifeIndexAt(planet, up, T, wDepth, R, wood, grass);
  }

  return {
    heightM, lowM, highM, names, shares, slope, warmthK, rainMYear,
    craterAge, plate, ...(crust ? { plateCount: crust.plates.length / 8 } : {}),
    plateSpeedMmYr, plateVelMmYr, floorAgeMyr, volcanicHeatWm2,
    waterDepthM, riverFlowM3S, ice, soil: soilArr, biome, life,
  };
}
