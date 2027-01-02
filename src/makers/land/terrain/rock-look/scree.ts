import { clamp, TAU } from '../../../../core/math/vec';
import type { Metres, Radians, UnitInterval } from '../../../../core/units';
import { bit, hash, mix, noise2D, sat, smooth } from '../patterns/lib.ts';
import type { RockMaterialId } from '../crags/rock-profiles';
import type { RockFaceRecord } from './records';

export interface ScreeApronSample {
  readonly heightM: Metres;
  readonly slopeTan: number;
  readonly coverShare: UnitInterval;
  readonly meanStoneSizeM: Metres;
  readonly talusShare: UnitInterval;
}

export interface ScreeStoneRecord {
  readonly id: number;
  readonly alongM: Metres;
  readonly awayM: Metres;
  readonly heightM: Metres;
  readonly halfM: readonly [Metres, Metres, Metres];
  readonly radiusM: Metres;
  readonly sinkM: Metres;
  readonly yawRad: Radians;
  readonly tiltAlong: number;
  readonly tiltAway: number;
  readonly angularity: UnitInterval;
  readonly materialId: RockMaterialId;
}

export interface BankedSoilSample {
  readonly riseM: Metres;
  readonly finesShare: UnitInterval;
  readonly contactOcclusion: UnitInterval;
}

// source: src/makers/land/terrain/rock-look/scenes.ts apron, Bithell et al. (2014) ~35 deg angle of repose & downslope coarsening
export function screeApronAt(
  record: RockFaceRecord,
  alongM: Metres,
  awayFromFootM: Metres,
  cellM: Metres,
): ScreeApronSample {
  const { scree, seed } = record;
  const safeAwayM = Math.max(0, awayFromFootM);
  const gullySpacingM = Math.max(scree.apronReachM * 1.45, 22);
  const uGully = alongM / gullySpacingM;
  const g0 = Math.floor(uGully);
  let coneHeightM = 0;
  let dominantReachM = Math.max(3, scree.apronHeightM / scree.reposeTan);
  for (let dg = -1; dg <= 2; dg++) {
    const idx = g0 + dg;
    const h = hash(idx, 17, seed + 311);
    const centerAlongM = (idx + 0.5 + 0.55 * (bit(h, 0) - 0.5)) * gullySpacingM;
    const apexHeightM = scree.apronHeightM * (0.68 + 0.64 * bit(h, 10));
    const apexReachM = Math.max(3, apexHeightM / scree.reposeTan);
    const radialM = Math.hypot((alongM - centerAlongM) * 0.58, safeAwayM);
    const coneH = Math.max(0, apexHeightM - scree.reposeTan * radialM);
    if (coneH > coneHeightM) {
      coneHeightM = coneH;
      dominantReachM = apexReachM;
    }
  }
  const sheetHeightM = Math.max(0, scree.apronHeightM * 0.52 - scree.reposeTan * safeAwayM);
  const baseHeightM = Math.max(coneHeightM, sheetHeightM);
  const distFrac = sat(safeAwayM / Math.max(dominantReachM, 2));
  const toeSpreadM = Math.max(1.5, 0.22 * dominantReachM);
  const toeMergeM = 0.08 * Math.min(2.0, scree.apronHeightM) * Math.exp(-(((safeAwayM - dominantReachM) / toeSpreadM) ** 2));
  const smoothMicroM = smooth(2.0, 5.0, 2.2 / Math.max(cellM, 1e-4))
    * 0.06 * Math.min(1.2, scree.sizesM[0]) * noise2D(alongM / 4.2, safeAwayM / 4.2, seed + 317);
  const heightM = Math.max(0, baseHeightM + toeMergeM + smoothMicroM * smooth(dominantReachM * 1.35, 0, safeAwayM));

  const slopeTan = safeAwayM < dominantReachM
    ? scree.reposeTan * (1 - 0.24 * distFrac * distFrac)
    : 0.08 * Math.exp(-(safeAwayM - dominantReachM) / toeSpreadM);
  const talusShare = sat(smooth(dominantReachM * 1.35, dominantReachM * 0.15, safeAwayM) * smooth(0.04, 0.55, heightM));
  const coverShare = sat(scree.coverAtFoot * (0.25 + 0.75 * talusShare));
  const meanStoneSizeM = mix(scree.sizesM[2], scree.sizesM[0], sat(0.16 + 0.84 * distFrac * distFrac));
  return { heightM, slopeTan, coverShare, meanStoneSizeM, talusShare };
}

export function screeStonesIn(
  record: RockFaceRecord,
  alongMinM: Metres,
  alongMaxM: Metres,
  awayMinM: Metres,
  awayMaxM: Metres,
  cellM: Metres,
): readonly ScreeStoneRecord[] {
  const { scree, seed, materialId } = record;
  const stones: ScreeStoneRecord[] = [];
  const safeCellM = Math.max(cellM, 0.005);
  const tiers: readonly Metres[] = [
    scree.sizesM[0],
    scree.sizesM[1],
    scree.sizesM[2],
    Math.max(0.03, scree.sizesM[2] * 0.42),
  ];

  for (let tier = 0; tier < tiers.length; tier++) {
    const sizeM = tiers[tier]!;
    if (sizeM < 2.2 * safeCellM) break;
    const gridM = sizeM * 1.15;
    const iMin = Math.floor(alongMinM / gridM);
    const iMax = Math.floor(alongMaxM / gridM);
    const jMin = Math.floor(Math.max(0, awayMinM) / gridM);
    const jMax = Math.floor(Math.max(0, awayMaxM) / gridM);
    for (let j = jMin; j <= jMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        const cellHash = hash(i, j, seed + 331 + tier * 37);
        const alongM = (i + 0.5 + 0.7 * (bit(cellHash, 0) - 0.5)) * gridM;
        const awayM = (j + 0.5 + 0.7 * (bit(cellHash, 10) - 0.5)) * gridM;
        if (alongM < alongMinM || alongM > alongMaxM || awayM < awayMinM || awayM > awayMaxM) continue;

        const apron = screeApronAt(record, alongM, awayM, safeCellM);
        const downFrac = sat(awayM / Math.max(scree.apronReachM, 2));
        const tierBias = tier === 0
          ? 0.08 + 0.55 * downFrac * downFrac
          : tier === 1
            ? 0.22 + 0.45 * downFrac
            : tier === 2
              ? 0.48 - 0.12 * downFrac
              : 0.42 * (1 - 0.35 * downFrac);
        const chance = sat(apron.coverShare * tierBias);
        if (bit(cellHash, 20) >= chance) continue;

        const shapeHash = hash(cellHash, 1, 13);
        const poseHash = hash(cellHash, 2, 17);
        const halfX = 0.5 * sizeM * (0.62 + 0.38 * bit(shapeHash, 0));
        // source: Verdian et al. (2021) talus block axial ratios b:a ~ 0.57-0.64, c:a ~ 0.26-0.35
        const halfY = halfX * (0.55 + 0.14 * bit(shapeHash, 10));
        const halfZ = halfX * (0.26 + 0.14 * bit(shapeHash, 20));
        const radiusM = Math.hypot(halfX, halfY, halfZ);
        const sinkShare = 0.32 + 0.34 * bit(poseHash, 5);
        const sinkM = halfZ * sinkShare;
        const heightM = record.baseHeightM + apron.heightM + halfZ - sinkM;

        stones.push({
          id: shapeHash,
          alongM,
          awayM,
          heightM,
          halfM: [halfX, halfY, halfZ],
          radiusM,
          sinkM,
          yawRad: bit(poseHash, 20) * TAU,
          tiltAlong: 0.25 * (bit(poseHash, 0) - 0.5),
          tiltAway: -apron.slopeTan * 0.65 + 0.2 * (bit(poseHash, 10) - 0.5),
          angularity: clamp(1 - scree.wearShare * 4.5, 0.25, 0.96),
          materialId,
        });
      }
    }
  }
  return stones;
}

// source: legacy photo-real/src/contact.rs Bank::at
export function bankedSoilAt(
  stones: readonly ScreeStoneRecord[],
  alongM: Metres,
  awayM: Metres,
  downhillDir: readonly [number, number] = [0, 1],
  soilRiseShare: UnitInterval = 0.72,
): BankedSoilSample {
  const dirLen = Math.hypot(downhillDir[0], downhillDir[1]);
  const leeX = dirLen > 1e-6 ? downhillDir[0] / dirLen : 0;
  const leeY = dirLen > 1e-6 ? downhillDir[1] / dirLen : 1;
  let riseM = 0;
  let finesShare = 0;
  let contactOcclusion = 0;
  for (const stone of stones) {
    const planRadiusM = Math.max(0.02, Math.hypot(stone.halfM[0], stone.halfM[1]) * 0.75);
    const dx = alongM - stone.alongM;
    const dy = awayM - stone.awayM;
    const distRatio = Math.hypot(dx, dy) / planRadiusM;
    if (distRatio > 2.4) continue;
    const exposedTallM = Math.max(0.02, stone.halfM[2] * 2 - stone.sinkM);
    const side = (dx * leeX + dy * leeY) / Math.max(distRatio * planRadiusM, 1e-4);
    const irregularity = 0.6 + 0.4 * noise2D(dx / planRadiusM * 1.7 + bit(stone.id, 10) * 19, dy / planRadiusM * 1.7, 611);
    const collar = Math.exp(-((Math.max(0, distRatio - 0.75) / 0.42) ** 2));
    const ampM = exposedTallM * (0.20 - 0.13 * side) * irregularity * soilRiseShare;
    riseM = Math.max(riseM, ampM * collar);
    finesShare = Math.max(finesShare, collar * (0.70 - 0.40 * side) * irregularity * soilRiseShare);
    contactOcclusion = Math.max(contactOcclusion, collar * smooth(1.65, 0.75, distRatio) * (0.45 + 0.35 * (1 - side * 0.5)));
  }
  return {
    riseM,
    finesShare: sat(finesShare),
    contactOcclusion: sat(contactOcclusion),
  };
}
