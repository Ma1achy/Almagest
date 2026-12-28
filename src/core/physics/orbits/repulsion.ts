import { asinh, cosh, sinh } from '../../math/det';
import { add, scale, type Vector3 } from '../../math/vec';
import type { Metres, Seconds } from '../../units';
import type { State } from './conic';

type GravityParamM3S2 = number;

export interface Repulsion {
  mu: GravityParamM3S2;
  a: Metres;
  e: number;
  x: Vector3;
  y: Vector3;
  tp: Seconds;
}

// source: Repulsive inverse-square hyperbola, M = e sinh(F) + F, r = a (e cosh(F) + 1).
export function repelled(p: Repulsion, t: Seconds): State {
  const m = Math.sqrt(p.mu / p.a) / p.a * (t - p.tp);
  let f = asinh(m / (p.e + 1));
  f = m < 0 ? Math.min(f, -Math.min(-m, asinh(-m / p.e))) : Math.max(f, Math.min(m, asinh(m / p.e)));
  for (let i = 0; i < 40; i++) {
    const d = (p.e * sinh(f) + f - m) / (p.e * cosh(f) + 1);
    f -= d;
    if (Math.abs(d) < 1e-15 * (1 + Math.abs(f))) break;
  }
  const C = cosh(f), S = sinh(f), k = Math.sqrt(p.e * p.e - 1), n = Math.sqrt(p.mu / p.a) / (p.e * C + 1);
  return { r: add(scale(p.x, p.a * (p.e + C)), p.y, p.a * k * S), v: add(scale(p.x, n * S), p.y, n * k * C) };
}
