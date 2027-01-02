import { risingRamp } from '../../../../../core/math/smooth';
import type { Metres, Pixels, Radians } from '../../../../../core/units';
import {
  apertureForAngleM,
  detailReading,
  type DetailMedium,
  type GlassReading,
} from './glass';

export type SubjectKind =
  | 'star'
  | 'planet'
  | 'moon'
  | 'dwarf'
  | 'comet'
  | 'system'
  | 'nebula'
  | 'galaxy'
  | 'black-hole';

export type DetailStage = 'point' | 'disc' | 'surface' | 'below-floor';

export interface SubjectRule {
  readonly kind: SubjectKind;
  readonly handoverPx: Pixels;
  readonly surfacePx: Pixels;
  readonly medium: DetailMedium;
}

// source: docs/endless-zoom.md §3.5 and §3.6, unified angular-size handover thresholds and physical floors
export const SUBJECT_RULES: Readonly<Record<SubjectKind, SubjectRule>> = {
  star: { kind: 'star', handoverPx: 2, surfacePx: 16, medium: 'corona' },
  planet: { kind: 'planet', handoverPx: 2, surfacePx: 12, medium: 'ground' },
  moon: { kind: 'moon', handoverPx: 2, surfacePx: 12, medium: 'ground' },
  dwarf: { kind: 'dwarf', handoverPx: 2, surfacePx: 12, medium: 'ground' },
  comet: { kind: 'comet', handoverPx: 2, surfacePx: 12, medium: 'ground' },
  system: { kind: 'system', handoverPx: 2, surfacePx: 2, medium: 'ground' },
  nebula: { kind: 'nebula', handoverPx: 3, surfacePx: 64, medium: 'ionisation-front' },
  galaxy: { kind: 'galaxy', handoverPx: 3, surfacePx: 64, medium: 'warm-ionised-gas' },
  'black-hole': { kind: 'black-hole', handoverPx: 2, surfacePx: 16, medium: 'warm-ionised-gas' },
};

export interface HandoverShare {
  readonly pointShare: number;
  readonly discShare: number;
}

export interface AngularDetail {
  readonly kind: SubjectKind;
  readonly angleRad: Radians;
  readonly truePx: Pixels;
  readonly effectivePx: Pixels;
  readonly resolvedElements: number;
  readonly stage: DetailStage;
  readonly pixelM: Metres;
  readonly resolvedM: Metres;
  readonly floorM: Metres;
  readonly neededApertureM: Metres;
  readonly glassLimited: boolean;
  readonly belowFloor: boolean;
  readonly pointShare: number;
  readonly discShare: number;
  readonly note?: string;
}

export interface PickCandidate {
  readonly id: string;
  readonly xPx: Pixels;
  readonly yPx: Pixels;
  readonly diameterPx: Pixels;
  readonly apparentFlux: number;
}

export function angularDiameterRad(radiusM: Metres, distanceM: Metres): Radians {
  if (!(radiusM > 0 && distanceM > 0 && Number.isFinite(radiusM) && Number.isFinite(distanceM))) return 0;
  if (radiusM >= distanceM) return Math.PI;
  const ratio = radiusM / distanceM;
  return ratio < 1e-4 ? 2 * ratio : 2 * Math.asin(ratio);
}

export function diameterPixels(radiusM: Metres, distanceM: Metres, focalPx: Pixels): Pixels {
  return angularDiameterRad(radiusM, distanceM) * focalPx;
}

export function pointToDiscShare(diameterPx: Pixels, handoverPx: Pixels = 2): HandoverShare {
  if (diameterPx <= handoverPx) return { pointShare: 1, discShare: 0 };
  const full = 1.5 * handoverPx;
  if (diameterPx >= full) return { pointShare: 0, discShare: 1 };
  const discShare = risingRamp(handoverPx, full, diameterPx);
  return { pointShare: 1 - discShare, discShare };
}

export function evaluateAngularDetail(
  kind: SubjectKind,
  radiusM: Metres,
  distanceM: Metres,
  focalPx: Pixels,
  glass: GlassReading,
  mediumOverride?: DetailMedium,
): AngularDetail {
  const rule = SUBJECT_RULES[kind];
  const angleRad = angularDiameterRad(radiusM, distanceM);
  const truePx = angleRad * focalPx;
  const resolvedElements = glass.resolutionRad > 0 ? angleRad / glass.resolutionRad : Infinity;
  const effectivePx = glass.glassLimited ? Math.min(truePx, resolvedElements * 2) : truePx;
  const medium = mediumOverride ?? rule.medium;
  const detail = detailReading(distanceM, focalPx, medium, glass);

  let stage: DetailStage;
  if (detail.belowFloor) stage = 'below-floor';
  else if (effectivePx < rule.handoverPx) stage = 'point';
  else if (effectivePx < rule.surfacePx) stage = 'disc';
  else stage = 'surface';

  const share = pointToDiscShare(effectivePx, rule.handoverPx);
  const neededApertureM = angleRad > 0 ? apertureForAngleM(0.5 * angleRad, glass.wavelengthUm) : Infinity;

  return {
    kind,
    angleRad,
    truePx,
    effectivePx,
    resolvedElements,
    stage,
    pixelM: detail.pixelM,
    resolvedM: detail.resolvedM,
    floorM: detail.floorM,
    neededApertureM,
    glassLimited: glass.glassLimited,
    belowFloor: detail.belowFloor,
    pointShare: share.pointShare,
    discShare: share.discShare,
    ...(detail.note !== undefined && { note: detail.note }),
  };
}

// source: docs/endless-zoom.md §3.10, click locks onto smallest resolved disc (> 2 px) under pointer, else brightest point within 8 px
export function pickCandidate(
  candidates: readonly PickCandidate[],
  xPx: Pixels,
  yPx: Pixels,
  pointReachPx: Pixels = 8,
): PickCandidate | undefined {
  let bestDisc: PickCandidate | undefined;
  let bestPoint: PickCandidate | undefined;
  for (const item of candidates) {
    const dist = Math.hypot(item.xPx - xPx, item.yPx - yPx);
    if (item.diameterPx > 2 && dist <= 0.5 * item.diameterPx) {
      if (!bestDisc || item.diameterPx < bestDisc.diameterPx) bestDisc = item;
    }
    if (dist <= pointReachPx) {
      if (!bestPoint || item.apparentFlux > bestPoint.apparentFlux) bestPoint = item;
    }
  }
  return bestDisc ?? bestPoint;
}
