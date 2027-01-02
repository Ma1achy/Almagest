import type { Sheet as GroundSheet } from '../../../../../engine/render/ground/relief';
import { paintedSoilIndex } from '../page/samples';
import { formingReading, livingReading } from '../../../../../makers/land/planet-sites/land/ground/readings';
import { CELLS, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { len } from '../../../../../makers/land/terrain/noise';
import { exitanceWm2 } from '../../../../../core/physics/light/stellar';
import { DEFAULT_DEPTH_BAR, gasAt } from '../../giants/profile';
import { holdsSea, wet } from '../../../../../makers/land/planet-sites/wet';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';
import { lavaSoils, molten, sortOf } from '../../../../../makers/land/planet-sites/made/index';
import { steep } from '../page/index';
import { dryRockWarmthK, madeMatter } from '../made/matter';
import { gatherForSteps, listOf, matter, sheetPlaces, type Matter, type Sheet, type World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { biomeIndexAt, craterAgeAt, iceShareAt, lifeIndexAt, volcanicHeatAt } from './surface-fields';
import type { PageJob } from '../page/work';

export interface Patch {
  sheet?: GroundSheet;
  relief?: Float32Array;
  stage?: 'form' | 'climate' | 'coarse' | 'plain';
  missing?: string;
  painted?: true;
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

export function paintSoils({ paint }: Pick<Sheet, 'paint'>, at: number, shares: Float64Array, water: number): number {
  const part = paint?.share[at] ?? 0;
  if (!paint || part <= 0) return water;
  for (let k = 0; k < shares.length; k++) shares[k]! *= 1 - part;
  shares[paintedSoilIndex(paint.way[at]!, shares.length)]! += part;
  return paint.water[at]! + water * (1 - part);
}

export function samplePatch(w: World, job: Pick<PageJob, 'face' | 'level' | 'i' | 'j'> & Partial<PageJob>, side: number): Patch {
  const run = samplePatchSteps(w, job, side);
  let step = run.next();
  while (!step.done) step = run.next();
  return step.value;
}

export function* samplePatchSteps(w: World, { face, level, i, j }: Pick<PageJob, 'face' | 'level' | 'i' | 'j'> & Partial<PageJob>, side: number): Generator<void, Patch> {
  if (w.planet?.giant) return sampleGasPatch(w.planet, w.radiusM, { face, level, i, j }, side);
  const count = (side + 1) ** 2, texel = texelM(w.radiusM, level) * CELLS / side;
  const heightM = new Float64Array(count), names = w.made && lavaSoils(w.made) || listOf(w);
  const shares = new Float32Array(count * names.length);
  const waters = new Float32Array(count);
  const slope = new Float32Array(count);
  const soilArr = new Float32Array(count), damp = new Float32Array(count), pebbles = new Float32Array(count);
  const biome = new Uint8Array(count);
  const life = new Uint8Array(count);
  const living = w.living, planet = living?.planet, watered = planet ?? w.forming?.planet, globe = living?.globe, crust = globe?.crust;
  const isWet = !!planet && wet(planet);
  const isMadeLava = !!w.made && molten(w.made.kind);
  const isMadeIce = !!w.made && sortOf(w.made.kind) === 'ice';
  const hasCraters = !living && (!w.made || !!w.made.old.craters);
  const hasVolcanic = !!crust || isMadeLava || (!living && !w.made && w.inside.shields.length > 0);
  const hasIce = isMadeIce || (!!planet && (isWet || planet.warmth < 275));

  const warmthK = new Float32Array(count);
  const rainMYear = isWet ? new Float32Array(count) : undefined;
  const craterAge = hasCraters ? new Float32Array(count) : undefined;
  let plateCount: number | undefined;
  const plate = crust ? new Uint8Array(count) : undefined;
  const plateSpeedMmYr = crust ? new Float32Array(count) : undefined;
  const plateVelMmYr = crust ? new Float32Array(count * 3) : undefined;
  const floorAgeMyr = crust ? new Float32Array(count) : undefined;
  const volcanicHeatWm2 = hasVolcanic ? new Float32Array(count) : undefined;
  const waterDepthM = !!watered && holdsSea(watered) || w.skins?.length || w.reliefSites?.length ? new Float32Array(count) : undefined;
  const riverFlowM3S = isWet && globe!.rivers.length > 0 ? new Float32Array(count) : undefined;
  const ice = hasIce ? new Float32Array(count) : undefined;
  const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
  let lowM = Infinity, highM = -Infinity;
  yield* gatherForSteps(w, face, level, i * CELLS - 1, j * CELLS - 1, CELLS + 2);
  for (let y = 0, n = 0; y <= side; y++) {
    if (y > 0) yield;
    for (let x = 0; x <= side; x++, n++) {
    const a = i * CELLS + x * CELLS / side, b = j * CELLS + y * CELLS / side;
    const up = direction(face, nodeAt(level, a), nodeAt(level, b));
    const { sheet: page, fill } = sheetPlaces(w, face, level, a - 1, b - 1, 3, 3);
    fill(4);
    const h = heightM[n] = page.h[4]!;
    lowM = Math.min(lowM, h);
    highM = Math.max(highM, h);
    if (w.forming) {
      const reading = formingReading(w.forming, up, page, 4, texel, soil);
      if (waterDepthM) waterDepthM[n] = reading.waterDepthM;
      shares.set(soil.share, n * names.length);
      continue;
    }
    fill(1); fill(3); fill(5); fill(7);
    const rise = steep(w, face, level, page, 1, 1);
    const tan = len(rise);
    slope[n] = tan;
    let T: number, R = 0, wood = 0, grass = 0, lavaShare = 0, wDepth = 0;
    let ch: Float64Array | undefined;
    let chOff = 0;

    if (w.made) {
      ({ warmthK: T, lavaShare, ch, chOff } = madeMatter(w, w.made, page, up, page.reliefM?.[4] ?? h, tan, texel, names, soil));
    } else {
      matter(w, up, page, 4, rise, texel, soil);
      waters[n] = soil.water ?? 0;
      if (living) {
        const reading = livingReading(living, w.radiusM, up, page, 4, rise, texel);
        const { climate } = reading;
        T = climate.T;
        R = climate.R;
        wood = climate.wood;
        grass = climate.grass;
        if (rainMYear) rainMYear[n] = R;
        if (waterDepthM) waterDepthM[n] = wDepth = reading.waterDepthM;
        if (riverFlowM3S) riverFlowM3S[n] = reading.flowM3S;
        if (reading.plate && plate && plateSpeedMmYr && plateVelMmYr && floorAgeMyr) {
          const { index, count, velocityMmYr, floorAgeMyr: age } = reading.plate;
          plateCount = count;
          plate[n] = index;
          plateSpeedMmYr[n] = Math.hypot(...velocityMmYr);
          plateVelMmYr.set(velocityMmYr, 3 * n);
          floorAgeMyr[n] = age;
        }
      } else T = dryRockWarmthK(up);
    }
    waters[n] = paintSoils(page, 4, soil.share, waters[n]!);
    shares.set(soil.share, n * names.length);

    if (page.poolsM?.[4] && waterDepthM) waterDepthM[n] = wDepth = page.poolsM[4];
    if (page.skin && waterDepthM) waterDepthM[n] = wDepth = page.skin.depthM[4]!;
    warmthK[n] = T;
    soilArr[n] = soil.loose;
    pebbles[n] = soil.cover[3];
    damp[n] = soil.wet ?? 0;
    if (craterAge) craterAge[n] = craterAgeAt(w, page, 4, ch, chOff) ?? 0;
    if (volcanicHeatWm2) {
      volcanicHeatWm2[n] = volcanicHeatAt(w, up, ch, chOff) ?? (isMadeLava ? exitanceWm2(T) : 0);
    }
    const iceHere = iceShareAt(w, soil, ch, chOff) ?? 0;
    if (ice) ice[n] = iceHere;
    biome[n] = biomeIndexAt(w, page.reliefM?.[4] ?? h, T, wDepth, iceHere, wood, grass, soil.loose, lavaShare);
    life[n] = lifeIndexAt(planet, up, T, wDepth, R, wood, grass);
    }
  }

  if (w.forming) return { stage: w.forming.globe.air ? 'climate' : 'form', heightM, lowM, highM, names, shares, waters, waterDepthM };
  return {
    heightM, lowM, highM, names, shares, waters, slope, warmthK, rainMYear,
    craterAge, plate, ...(crust ? { plateCount } : {}),
    plateSpeedMmYr, plateVelMmYr, floorAgeMyr, volcanicHeatWm2,
    waterDepthM, riverFlowM3S, ice, soil: soilArr, damp, pebbles, biome, life,
  };
}
