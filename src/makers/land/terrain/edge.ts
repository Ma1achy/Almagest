import { flat } from './noise.ts';

export const folded = (out: number, deep: number): number => { let q = out / (2 * deep); q -= Math.floor(q); q *= 2 * deep; return q < deep ? q : 2 * deep - q; };
export const edgePoint = { x: 0, y: 0 };
export interface Band { size: number; low?: readonly [number, number]; high?: readonly [number, number]; seed?: number }
export function past(B: Band, x: number, y: number): void {
  const S = B.size, e = Math.max(-x, x - S, -y, y - S); edgePoint.x = x; edgePoint.y = y; if (e <= 0) return;
  const s = B.seed ?? 1, a = 0.14 * S * Math.min(1, e / (0.6 * S)), l = 0.9 * S, X = x + a * flat(x / l, y / l, s + 901), Y = y + a * flat(x / l, y / l, s + 902), one = (v: number, q: 0 | 1) => (v < 0 ? folded(-v, B.low?.[q] ?? S) : v > S ? S - folded(v - S, B.high?.[q] ?? S) : v);
  edgePoint.x = one(X, 0); edgePoint.y = one(Y, 1);
}
