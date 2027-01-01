import { add, len, scale } from '../../math/vec';
import type { Seconds } from '../../units';
import type { State } from './conic';

type GravityParamM3S2 = number;
// source: OURS, the share of the free-fall time at the place a body has reached; a circle closes to a millionth of its radius
const STEP_SHARE = .05;

// source: Burns, Lamy & Soter 1979, light takes its share from gravity, so a grain falls as about a lighter star, or is driven off where the share is over one; fourth-order Runge-Kutta
export function pushed(gravityM3S2: GravityParamM3S2, lightShare: number, from: State, forS: Seconds): State {
  const mu = gravityM3S2 * (1 - lightShare), stiff = gravityM3S2 * Math.max(1, Math.abs(1 - lightShare));
  let { r, v } = from, left = forS;
  const fall = (at: State['r']) => { const d = len(at); return scale(at, -mu / (d * d * d)); };
  while (left > 0) {
    const d = len(r), step = Math.min(left, STEP_SHARE * Math.sqrt(d * d * d / stiff)), half = step / 2;
    const a1 = fall(r), v2 = add(v, a1, half), a2 = fall(add(r, v, half)), v3 = add(v, a2, half), a3 = fall(add(r, v2, half)), v4 = add(v, a3, step), a4 = fall(add(r, v3, step));
    r = add(r, add(add(v, v2, 2), add(v4, v3, 2)), step / 6);
    v = add(v, add(add(a1, a2, 2), add(a4, a3, 2)), step / 6);
    left -= step;
  }
  return { r, v };
}
