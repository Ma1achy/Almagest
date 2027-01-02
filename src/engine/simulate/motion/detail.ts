import { clamp, mix, smoothStep } from '../../../makers/shared/motion/det';
import { MOTION_STEP_HZ } from './spring';

export interface MotionDetailShare {
  readonly full: number;
  readonly plain: number;
  readonly few: number;
}

// source: rosse_motion detail.rs share — continuous screen-pixel LOD weights with per-body hysteresis.
export function detailShareAt(
  heightPx: number,
  missShares: readonly [plainMiss: number, fewMiss: number],
  maxErrorPx: number,
  ownOffset01: number,
): MotionDetailShare {
  const k = mix(0.88, 1.14, ownOffset01);
  const a = (maxErrorPx / missShares[0]) * k;
  const b = (maxErrorPx / missShares[1]) * k;
  const full = smoothStep(0.8 * a, 1.25 * a, heightPx);
  const rawFew = 1 - smoothStep(0.8 * b, 1.25 * b, heightPx);
  const few = rawFew * (1 - full);
  return { full, plain: 1 - full - few, few };
}

// source: rosse_motion detail.rs steps — cubic step rate bounding error to < 1/3 px.
export function adaptiveStepHz(pxPerM: number, maxAccelMps2: number): number {
  return clamp(Math.sqrt(Math.max(0, (pxPerM * maxAccelMps2) / 27)), 4, MOTION_STEP_HZ);
}
