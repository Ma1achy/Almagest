import { integrate } from '../../../math/integration/quadrature';

// source: 3 sqrt 3, the impact parameter in GM/c^2 under which a still hole takes a ray in
const CAUGHT = 3 * Math.sqrt(3);

export const catchAngle = (r: number): number => Math.asin(Math.min(1, CAUGHT * Math.sqrt(1 - 2 / r) / r));

// source: e0d9805e3 src/engine/light/lens/bend.ts `sweep`, the integral of the path itself: the angle swept round a still hole by the ray that an eye at rest at r GM/c^2 sees at `turn` from it
export function sweep(r: number, turn: number): number | null {
  const lapse = Math.sqrt(1 - 2 / r), b = r * Math.sin(turn) / lapse;
  if (b < 1e-9 * r) return turn < 1 ? null : 0;
  const q = 1 / (b * b), u0 = 1 / r;
  if (b <= CAUGHT) return turn < Math.PI / 2 ? null : integrate(u => [1 / Math.sqrt(q - u * u + 2 * u * u * u)], 0, u0, 1e-11)[0]!;
  let lo = 0, hi = 1 / 3;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (q - m * m + 2 * m * m * m > 0) lo = m; else hi = m; }
  const top = (lo + hi) / 2;
  const from = (u: number) => integrate(v => { const x = top - v * v; return [2 / Math.sqrt(Math.max(top + x - 2 * (top * top + top * x + x * x), 1e-300))]; }, 0, Math.sqrt(Math.max(top - u, 0)), 1e-11)[0]!;
  const whole = from(0), part = u0 >= top ? 0 : from(u0);
  return turn < Math.PI / 2 ? whole + part : whole - part;
}

export interface SeenAt { readonly turn: number; readonly gain: number }
export interface SkyBend { readonly images: (source: number) => readonly SeenAt[] }

const KNOTS = 192, CROWD = 14, MOST_GAIN = 1e3;
export function skyBend(r: number): SkyBend {
  const edge = catchAngle(r), turns = new Float64Array(KNOTS), sources = new Float64Array(KNOTS);
  for (let i = 0; i < KNOTS; i++) {
    const share = Math.max(1e-7, (Math.exp(CROWD * i / (KNOTS - 1)) - 1) / (Math.exp(CROWD) - 1));
    turns[i] = Math.min(Math.PI - 1e-7, edge + (Math.PI - edge) * share);
    sources[i] = Math.PI - (sweep(r, turns[i]!) ?? Infinity);
  }
  const find = (source: number): SeenAt | undefined => {
    if (!(source > sources[0]! && source < sources[KNOTS - 1]!)) return undefined;
    let lo = 0, hi = KNOTS - 1;
    while (hi - lo > 1) { const mid = lo + hi >> 1; if (sources[mid]! <= source) lo = mid; else hi = mid; }
    const slope = (turns[hi]! - turns[lo]!) / (sources[hi]! - sources[lo]!), turn = turns[lo]! + (source - sources[lo]!) * slope;
    return { turn, gain: Math.min(MOST_GAIN, Math.abs(slope * Math.sin(turn) / Math.max(Math.abs(Math.sin(source)), 1e-6))) };
  };
  return { images: source => [find(source), find(-source)].filter(image => image !== undefined) };
}
