import { pixelFootprint } from '../../../../../core/math/geometry/projection';
import type { Metres, Pixels, Radians } from '../../../../../core/units';

export interface ForegroundGrid {
  readonly grid: number;
  readonly raysPerNode: number;
  readonly mode: 'full' | 'grid' | 'single';
}

export interface InterveningAnchor {
  readonly distanceM: Metres;
  readonly radiusM: Metres;
  readonly label?: string;
}

export type StretchRole = 'foreground' | 'intervening' | 'target' | 'background';

export interface RayStretch {
  readonly index: number;
  readonly nearM: Metres;
  readonly farM: Metres;
  readonly originM: Metres;
  readonly role: StretchRole;
  readonly label?: string;
  readonly halfWidthM: Metres;
  readonly worstErrorPx: Pixels;
  readonly foreground: ForegroundGrid;
}

export interface StretchPlanOptions {
  readonly nearM: Metres;
  readonly farM: Metres;
  readonly targetM: Metres;
  readonly targetRadiusM?: Metres;
  readonly focalPx: Pixels;
  readonly widthPx: Pixels;
  readonly heightPx: Pixels;
  readonly intervening?: readonly InterveningAnchor[];
  readonly maxRatio?: number;
  readonly targetHalfWidths?: number;
}

// source: IAU definition, 648000 / pi arcseconds per radian
const ARCSEC_PER_RAD = 648000 / Math.PI;
// source: docs/endless-zoom.md §3.2, foreground angular thresholds (2 deg, 0.2 deg, 20 arcsec)
const TWO_DEG_RAD: Radians = (2 * Math.PI) / 180;
const FIFTH_DEG_RAD: Radians = (0.2 * Math.PI) / 180;
const TWENTY_ARCSEC_RAD: Radians = 20 / ARCSEC_PER_RAD;
// source: docs/endless-zoom.md §3.1, at most one stretch origin per factor of 1000 in depth
const DEFAULT_MAX_RATIO = 1000;
// source: docs/endless-zoom.md §3.1, five picture half-widths around the target holds f32 error well below 0.001 px
const DEFAULT_TARGET_HALF_WIDTHS = 5;
// source: IEEE 754 binary32 3-axis direction rounding bound ~2^-23
const F32_DIR_EPS = 2 ** -23;

export function foregroundGrid(fieldRad: Radians): ForegroundGrid {
  if (fieldRad >= TWO_DEG_RAD) return { grid: 0, raysPerNode: 1, mode: 'full' };
  if (fieldRad >= FIFTH_DEG_RAD) return { grid: 33, raysPerNode: 8, mode: 'grid' };
  if (fieldRad >= TWENTY_ARCSEC_RAD) return { grid: 9, raysPerNode: 8, mode: 'grid' };
  return { grid: 1, raysPerNode: 8, mode: 'single' };
}

interface RawSpan {
  readonly nearM: Metres;
  readonly farM: Metres;
  readonly originM: Metres;
  readonly role: StretchRole;
  readonly label?: string;
}

function fillGeometricGap(
  out: RawSpan[],
  fromM: Metres,
  toM: Metres,
  role: 'foreground' | 'background',
  maxRatio: number,
): void {
  if (!(toM > fromM * (1 + 1e-12))) return;
  const ratio = toM / fromM;
  const count = Math.max(1, Math.ceil(Math.log(ratio) / Math.log(maxRatio)));
  const step = ratio ** (1 / count);
  let cursor = fromM;
  for (let i = 0; i < count; i++) {
    const next = i === count - 1 ? toM : cursor * step;
    out.push({ nearM: cursor, farM: next, originM: Math.sqrt(cursor * next), role });
    cursor = next;
  }
}

export function planStretches(options: StretchPlanOptions): readonly RayStretch[] {
  const nearM = Math.max(options.nearM, 1e-4);
  const targetM = Math.max(options.targetM, nearM * 1.001);
  const farM = Math.max(options.farM, targetM * 1.001);
  const maxRatio = Math.max(options.maxRatio ?? DEFAULT_MAX_RATIO, 2);
  const targetHalfWidths = Math.max(options.targetHalfWidths ?? DEFAULT_TARGET_HALF_WIDTHS, 1);
  const halfDiagPx = 0.5 * Math.hypot(options.widthPx, options.heightPx);
  const fieldRad = 2 * Math.atan(options.heightPx / (2 * options.focalPx));
  const fg = foregroundGrid(fieldRad);

  const targetHalfWidthM = pixelFootprint(targetM, options.focalPx) * halfDiagPx;
  const desiredHalfSpanM = Math.max(
    options.targetRadiusM ?? 0,
    targetHalfWidths * targetHalfWidthM,
  );
  const targetHalfSpanM = Math.min(desiredHalfSpanM, 0.25 * targetM, farM - targetM, targetM - nearM);
  const targetNearM = Math.max(nearM, targetM - targetHalfSpanM);
  const targetFarM = Math.min(farM, targetM + targetHalfSpanM);

  const anchors: { nearM: Metres; farM: Metres; originM: Metres; role: StretchRole; label?: string }[] = [];
  for (const item of options.intervening ?? []) {
    if (!(item.distanceM > nearM && item.distanceM < targetNearM)) continue;
    const itemHalfWidthM = pixelFootprint(item.distanceM, options.focalPx) * halfDiagPx;
    const span = Math.min(
      Math.max(item.radiusM, targetHalfWidths * itemHalfWidthM),
      0.25 * item.distanceM,
      item.distanceM - nearM,
      targetNearM - item.distanceM,
    );
    if (!(span > 0)) continue;
    anchors.push({
      nearM: item.distanceM - span,
      farM: item.distanceM + span,
      originM: item.distanceM,
      role: 'intervening',
      ...(item.label !== undefined && { label: item.label }),
    });
  }
  anchors.sort((a, b) => a.originM - b.originM);

  const cleaned: typeof anchors = [];
  for (const anchor of anchors) {
    const prev = cleaned.at(-1);
    if (prev && anchor.nearM < prev.farM) {
      const mid = 0.5 * (prev.originM + anchor.originM);
      prev.farM = Math.min(prev.farM, mid);
      const nextNear = Math.max(anchor.nearM, mid);
      if (anchor.farM > nextNear) cleaned.push({ ...anchor, nearM: nextNear });
    } else {
      cleaned.push({ ...anchor });
    }
  }

  const raw: RawSpan[] = [];
  let cursor = nearM;
  for (const anchor of cleaned) {
    fillGeometricGap(raw, cursor, anchor.nearM, 'foreground', maxRatio);
    raw.push(anchor);
    cursor = anchor.farM;
  }
  fillGeometricGap(raw, cursor, targetNearM, 'foreground', maxRatio);
  raw.push({ nearM: targetNearM, farM: targetFarM, originM: targetM, role: 'target', label: 'target' });
  fillGeometricGap(raw, targetFarM, farM, 'background', maxRatio);

  return raw.map((span, index) => {
    const halfWidthM = pixelFootprint(span.originM, options.focalPx) * halfDiagPx;
    const halfSpanM = Math.max(span.originM - span.nearM, span.farM - span.originM);
    const worstErrorPx = (F32_DIR_EPS * halfSpanM * options.focalPx) / Math.max(span.nearM, 1e-6);
    return {
      index,
      nearM: span.nearM,
      farM: span.farM,
      originM: span.originM,
      role: span.role,
      ...(span.label !== undefined && { label: span.label }),
      halfWidthM,
      worstErrorPx,
      foreground: span.role === 'foreground' ? fg : { grid: 0, raysPerNode: 1, mode: 'full' },
    };
  });
}

export function stretchForDepth(stretches: readonly RayStretch[], depthM: Metres): RayStretch | undefined {
  for (const stretch of stretches) {
    if (depthM >= stretch.nearM && depthM <= stretch.farM) return stretch;
  }
  return undefined;
}
