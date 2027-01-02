import * as det from '../../../core/math/det';
import { clamp, len, unit, type Vector3 } from '../../../core/math/vec';
import { equatorRadiusM } from '../../../core/physics/dynamics/figure';
import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { FigureSolution, StrangeFault } from './record';

export function figureBoundsM({ axisXM, axisYM, axisZM, meanRadiusM, lobeSeparationM, secondLobeRadiusM }: FigureSolution) {
  if (!lobeSeparationM) return { low: Math.min(axisXM, axisYM, axisZM), high: Math.max(axisXM, axisYM, axisZM) };
  return { low: Math.min(meanRadiusM, secondLobeRadiusM) * 0.25, high: lobeSeparationM + Math.max(meanRadiusM, secondLobeRadiusM) * 1.2 };
}

export function surfaceRadiusAlong(figure: FigureSolution, direction: Readonly<Vector3>): Result<number, StrangeFault> {
  const length = len(direction);
  if (!(length > 0 && Number.isFinite(length))) {
    return failed({ kind: 'invalid-direction', direction: [direction[0], direction[1], direction[2]] });
  }
  const u = unit(direction, length);
  if (figure.kind === 'contact-binary') {
    const r1 = figure.meanRadiusM;
    const r2 = figure.secondLobeRadiusM;
    const sep = figure.lobeSeparationM;
    const c1 = -sep * (r2 * r2 * r2) / (r1 * r1 * r1 + r2 * r2 * r2);
    const c2 = sep + c1;
    const evalSdf = (dist: number) => {
      const px = u[0] * dist;
      const py = u[1] * dist;
      const pz = u[2] * dist * (figure.axisYM / Math.max(1, figure.axisZM));
      const d1 = det.hypot(px - c1, py, pz) - r1;
      const d2 = det.hypot(px - c2, py, pz) - r2;
      const k = figure.neckRadiusM * 0.85;
      const h = clamp(0.5 + 0.5 * (d2 - d1) / Math.max(1, k), 0, 1);
      return d2 * (1 - h) + d1 * h - k * h * (1 - h);
    };
    let { low, high } = figureBoundsM(figure);
    for (let i = 0; i < 40; i++) {
      const mid = 0.5 * (low + high);
      if (evalSdf(mid) < 0) low = mid;
      else high = mid;
    }
    return succeeded(0.5 * (low + high));
  }
  const qx = u[0] / figure.axisXM;
  const qy = u[1] / figure.axisYM;
  const qz = u[2] / figure.axisZM;
  const denom = Math.sqrt(qx * qx + qy * qy + qz * qz);
  return succeeded(denom > 0 ? 1 / denom : figure.meanRadiusM);
}

export function figureRadiusM(figure: FigureSolution, direction: Vector3): number {
  const radius = surfaceRadiusAlong(figure, direction);
  return radius.ok ? radius.value : broken('Give the body a finite nonzero cube direction.');
}

interface Balled { readonly radiusM: number; readonly land?: { readonly datum?: { readonly figure: FigureSolution } }; readonly planet?: { readonly flattening?: number } }
// source: OURS, lengths along the axes of a figure times these turn its ellipsoid into the ball of its mean radius, horizons and straight rays kept; a pair of touching lobes has no such ball
export function toBall({ radiusM, land, planet }: Balled): Vector3 | undefined {
  const figure = land?.datum?.figure;
  if (figure) return figure.lobeSeparationM ? undefined : [radiusM / figure.axisXM, radiusM / figure.axisYM, radiusM / figure.axisZM];
  if (!planet?.flattening) return undefined;
  const wide = radiusM / equatorRadiusM(radiusM, planet.flattening);
  return [wide, wide, wide / (1 - planet.flattening)];
}
