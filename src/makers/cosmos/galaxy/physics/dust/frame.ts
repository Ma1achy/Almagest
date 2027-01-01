import * as det from '../../../../../core/math/det';
export interface DustFieldParams {
  topPeriod: number;
  ratio: number;
  shear: number;
  core: number;
  vertical: number;
  strength: number;
  regime: number;
  phase: [number, number, number];
  depth?: number;
  drive?: [number, number];
  flat?: boolean;
  lanes?: boolean;
  hand?: 1 | -1;
}

export type ShearFn = (r: number) => readonly [number, number];

export const logSpiralShear = (p: DustFieldParams): ShearFn => r => {
  const c2 = p.core * p.core, r2 = r * r;
  return [0.5 * det.log((r2 + c2) / c2), r2 / (r2 + c2)];
};

export function dustFrame(p: DustFieldParams, w: readonly [number, number, number], shear: ShearFn = logSpiralShear(p), age = 1) {
  const [angle, strain] = shear(det.hypot(w[0], w[1]));
  const hand = p.hand ?? 1, y = hand * w[1], theta = hand * angle * p.shear * age, g = strain * p.shear * age;
  const c = det.cos(theta), s = det.sin(theta);
  const stretch = Math.max(0.5 * (Math.abs(g) + Math.sqrt(4 + g * g)), p.vertical);
  return { q: [c * w[0] - s * y, s * w[0] + c * y, w[2] * p.vertical] as const, stretch };
}
