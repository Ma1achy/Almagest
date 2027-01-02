import { Dice } from '../../../../core/random/dice';
import type { Millimetres, Radians } from '../../../../core/units';
import type { CatEyeGeometry } from '../capture/records';
import type { IrisRecord } from './prescription';

export interface BladeEdge {
  readonly normalX: number;
  readonly normalY: number;
  readonly apothemMm: Millimetres;
  readonly arcRadiusMm: Millimetres;
}

export interface DustSpeck {
  readonly xMm: Millimetres;
  readonly yMm: Millimetres;
  readonly radiusMm: Millimetres;
  readonly opacity: number;
}

export interface PupilScratch {
  readonly xMm: Millimetres;
  readonly yMm: Millimetres;
  readonly dirX: number;
  readonly dirY: number;
  readonly halfLengthMm: Millimetres;
  readonly halfWidthMm: Millimetres;
  readonly opacity: number;
}

export interface IrisGeometry {
  readonly pupilRadiusMm: Millimetres;
  readonly wideOpenRadiusMm: Millimetres;
  readonly obstructionRadiusMm: Millimetres;
  readonly blades: readonly BladeEdge[];
  readonly dust: readonly DustSpeck[];
  readonly scratches: readonly PupilScratch[];
  readonly catEye?: CatEyeGeometry;
  readonly fieldX: number;
  readonly fieldY: number;
  readonly stopScale: number;
}

function smoothStep(signedDistMm: number, edgeWidthMm: number): number {
  const t = 0.5 - signedDistMm / Math.max(edgeWidthMm, 1e-6);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

// source: regular N-gon area equals circle area pi * R^2 at apothem a = R * sqrt(pi / (N * tan(pi / N)))
function equalAreaApothemMm(radiusMm: Millimetres, bladeCount: number, arcRadiusMm: Millimetres): Millimetres {
  const halfSector = Math.PI / bladeCount;
  const polyApothem = radiusMm * Math.sqrt(Math.PI / (bladeCount * Math.tan(halfSector)));
  if (!Number.isFinite(arcRadiusMm) || arcRadiusMm > radiusMm * 50) {
    return polyApothem;
  }
  const roundness = Math.max(0, Math.min(1, radiusMm / Math.max(radiusMm, arcRadiusMm)));
  return polyApothem + (radiusMm - polyApothem) * roundness * roundness;
}

export function buildIrisGeometry(
  iris: IrisRecord,
  focalLengthMm: Millimetres,
  fNumber: number,
  wideOpenFNumber: number,
  obstructionRatio = 0,
  catEye?: CatEyeGeometry,
  fieldX = 0,
  fieldY = 0,
): IrisGeometry {
  const pupilRadiusMm = focalLengthMm / Math.max(0.5, 2 * fNumber);
  const wideOpenRadiusMm = focalLengthMm / Math.max(0.5, 2 * wideOpenFNumber);
  const obstructionRadiusMm = pupilRadiusMm * Math.max(0, Math.min(0.88, obstructionRatio));
  const stopScale = Math.max(1, fNumber / Math.max(0.5, wideOpenFNumber));
  const blades: BladeEdge[] = [];

  const dice = new Dice(iris.seed ^ 0x51a7b391);
  const bladeCount = Math.floor(iris.bladeCount);
  const stoppedDown = bladeCount >= 3 && fNumber > wideOpenFNumber * 1.02;

  if (stoppedDown) {
    const arcRadiusMm = Number.isFinite(iris.bladeRadiusRatio) && iris.bladeRadiusRatio > 0
      ? Math.max(pupilRadiusMm * 1.001, iris.bladeRadiusRatio * wideOpenRadiusMm)
      : Infinity;
    const baseApothem = equalAreaApothemMm(pupilRadiusMm, bladeCount, arcRadiusMm);
    const turnRad: Radians = (iris.turnDeg * Math.PI) / 180;
    const err = Math.max(0, Math.min(0.08, iris.bladeErrorFrac));

    for (let j = 0; j < bladeCount; j++) {
      const angJitter = err > 0 ? dice.normal() * err * 0.65 : 0;
      const radJitter = err > 0 ? dice.normal() * err * 0.85 : 0;
      const angle = turnRad + (2 * Math.PI * j) / bladeCount + angJitter;
      blades.push({
        normalX: Math.cos(angle),
        normalY: Math.sin(angle),
        apothemMm: baseApothem * (1 + radJitter),
        arcRadiusMm,
      });
    }
  }

  const dust: DustSpeck[] = [];
  for (let i = 0; i < iris.dustCount; i++) {
    const r = Math.sqrt(dice.one()) * wideOpenRadiusMm * 0.92;
    const theta = dice.one() * 2 * Math.PI;
    dust.push({
      xMm: r * Math.cos(theta),
      yMm: r * Math.sin(theta),
      radiusMm: (0.012 + 0.03 * dice.one()) * wideOpenRadiusMm,
      opacity: 0.45 + 0.45 * dice.one(),
    });
  }

  const scratches: PupilScratch[] = [];
  for (let i = 0; i < iris.scratchCount; i++) {
    const r = Math.sqrt(dice.one()) * wideOpenRadiusMm * 0.7;
    const theta = dice.one() * 2 * Math.PI;
    const dirAng = dice.one() * Math.PI;
    scratches.push({
      xMm: r * Math.cos(theta),
      yMm: r * Math.sin(theta),
      dirX: Math.cos(dirAng),
      dirY: Math.sin(dirAng),
      halfLengthMm: (0.25 + 0.45 * dice.one()) * wideOpenRadiusMm,
      halfWidthMm: Math.max(0.015, 0.004 * wideOpenRadiusMm),
      opacity: 0.35 + 0.45 * dice.one(),
    });
  }

  return {
    pupilRadiusMm,
    wideOpenRadiusMm,
    obstructionRadiusMm,
    blades,
    dust,
    scratches,
    catEye,
    fieldX,
    fieldY,
    stopScale,
  };
}

export function irisSignedDistanceMm(geom: IrisGeometry, xMm: Millimetres, yMm: Millimetres): Millimetres {
  const r = Math.hypot(xMm, yMm);
  let sd = geom.blades.length > 0 ? -1e9 : r - geom.pupilRadiusMm;

  for (let i = 0; i < geom.blades.length; i++) {
    const b = geom.blades[i]!;
    let bladeSd: number;
    if (!Number.isFinite(b.arcRadiusMm) || b.arcRadiusMm > geom.pupilRadiusMm * 1e4) {
      bladeSd = xMm * b.normalX + yMm * b.normalY - b.apothemMm;
    } else {
      const centerOffset = b.arcRadiusMm - b.apothemMm;
      const cx = -centerOffset * b.normalX;
      const cy = -centerOffset * b.normalY;
      bladeSd = Math.hypot(xMm - cx, yMm - cy) - b.arcRadiusMm;
    }
    if (bladeSd > sd) sd = bladeSd;
  }

  if (geom.blades.length > 0) {
    const wideLimit = r - geom.wideOpenRadiusMm;
    if (wideLimit > sd) sd = wideLimit;
  }

  if (geom.obstructionRadiusMm > 1e-6) {
    const innerSd = geom.obstructionRadiusMm - r;
    if (innerSd > sd) sd = innerSd;
  }

  const cat = geom.catEye;
  const fieldR2 = geom.fieldX * geom.fieldX + geom.fieldY * geom.fieldY;
  if (cat && cat.frontRadiusRatio > 0 && fieldR2 > 1e-6) {
    const pR = geom.pupilRadiusMm;
    const frontR = cat.frontRadiusRatio * geom.stopScale * pR;
    const rearR = cat.rearRadiusRatio * geom.stopScale * pR;
    const df = Math.hypot(xMm - cat.frontOffsetRatio * geom.fieldX * pR, yMm - cat.frontOffsetRatio * geom.fieldY * pR) - frontR;
    const dr = Math.hypot(xMm - cat.rearOffsetRatio * geom.fieldX * pR, yMm - cat.rearOffsetRatio * geom.fieldY * pR) - rearR;
    if (df > sd) sd = df;
    if (dr > sd) sd = dr;
  }

  return sd;
}

export function irisRim(geom: IrisGeometry, turns: number): Float32Array<ArrayBuffer> {
  return Float32Array.from({ length: turns }, (_, k) => {
    const turn = (2 * Math.PI * k) / turns, x = Math.cos(turn), y = Math.sin(turn);
    let inside = 0, outside = geom.wideOpenRadiusMm;
    for (let step = 0; step < 24; step++) {
      const middle = (inside + outside) / 2;
      if (irisSignedDistanceMm(geom, x * middle, y * middle) < 0) inside = middle; else outside = middle;
    }
    return inside / geom.pupilRadiusMm;
  });
}

export function evaluateIrisTransmittance(
  geom: IrisGeometry,
  xMm: Millimetres,
  yMm: Millimetres,
  pixelWidthMm: Millimetres,
): number {
  const sd = irisSignedDistanceMm(geom, xMm, yMm);
  let amp = smoothStep(sd, pixelWidthMm);
  if (amp <= 1e-6) return 0;

  for (let i = 0; i < geom.dust.length; i++) {
    const d = geom.dust[i]!;
    const dist = Math.hypot(xMm - d.xMm, yMm - d.yMm) - d.radiusMm;
    const blocked = smoothStep(dist, pixelWidthMm) * d.opacity;
    amp *= 1 - blocked;
  }

  for (let i = 0; i < geom.scratches.length; i++) {
    const s = geom.scratches[i]!;
    const rx = xMm - s.xMm;
    const ry = yMm - s.yMm;
    const along = Math.abs(rx * s.dirX + ry * s.dirY) - s.halfLengthMm;
    const perp = Math.abs(-rx * s.dirY + ry * s.dirX) - s.halfWidthMm;
    const boxSd = Math.max(along, perp);
    const blocked = smoothStep(boxSd, pixelWidthMm) * s.opacity;
    amp *= 1 - blocked;
  }

  return Math.max(0, amp);
}
