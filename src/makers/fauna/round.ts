import { broken } from '../../core/result';
import type { Vector3 } from '../../core/matter/types';
import { onLand } from '../ways/way';
import type { LandWay } from '../records/things';
import { steps } from '../../universe/time/clock';
import { CLIP_S, clip, type Clip, type Who } from './core';

export interface Living { who: Who; gravity: number; day: number }
const HZ = 12, BONE = 5, SLOW_M_S = 0.12, OVER_S = 0.75, STEP_S = 0.5;
/** Knots over level ground from the middle of its round, m, and the share of the round at each. */
export interface Path { knots: readonly (readonly [x: number, y: number])[]; at: readonly number[] }

export function pathOf(c: Clip): Path {
  const f = new Float32Array(c.words.buffer, c.words.byteOffset, c.words.length), n = c.frames, hz = n / CLIP_S, root = (i: number) => { const o = ((i % n + n) % n) * c.bones * BONE; return [f[o + 2]!, f[o + 3]!] as const; };
  const half = Math.round(OVER_S * hz / 2), smooth = Array.from({ length: n }, (_, i) => { let x = 0, y = 0; for (let k = -half; k <= half; k++) { const p = root(i + k); x += p[0]; y += p[1]; } return [x / (2 * half + 1), y / (2 * half + 1)] as const; });
  const walks = smooth.map((_, i) => { const a = smooth[(i + n - half) % n]!, b = smooth[(i + half) % n]!; return Math.hypot(a[0] - b[0], a[1] - b[1]) * hz / (2 * half) > SLOW_M_S; });
  if (walks[0] || !walks.includes(true)) broken('A round begins standing, and walks at some time');
  const knots: (readonly [number, number])[] = [], at: number[] = [], put = (i: number) => { knots.push(smooth[i]!); at.push(i / n); };
  let stood = smooth[0]!; knots.push(stood); at.push(0);
  for (let i = 1; i < n; i++) {
    if (walks[i] && !walks[i - 1]) {
      knots.push(stood); at.push(i / n);
      const from = i; while (i < n && walks[i]) i++;
      const many = Math.max(2, Math.round((i - from) / hz / STEP_S)); for (let k = 1; k <= many; k++) put(Math.min(n - 1, Math.round(from + (i - from) * k / many)));
      stood = knots.at(-1)!;
    }
  }
  const end = knots.length - 1; if (Math.hypot(knots[end]![0] - knots[0]![0], knots[end]![1] - knots[0]![1]) > 0.3) broken('A round that does not come back');
  knots[end] = knots[0]!;
  return { knots, at };
}
/** `lift`: height of the ground at a knot over its plane, m, on the thing's own axes. */
export const wayOf = (p: Path, size: number, ahead: number, lift: (x: number, y: number) => number = () => 0): LandWay =>
  ({ way: 'land', periodS: CLIP_S, phase: ahead, at: p.at, knots: p.knots.map(([x, y]): Vector3 => [x * size, y * size, lift(x * size, y * size)]) });

const unpack = (w: number, s: number) => (w << (16 - s) >> 16) / 32767, pack = (a: number, b: number) => ((Math.round(b * 32767) & 0xffff) << 16 | Math.round(a * 32767) & 0xffff) >>> 0;
export function onWay(c: Clip, path: Path): Clip {
  const words = c.words.slice(), f = new Float32Array(words.buffer), w = wayOf(path, 1, 0);
  for (let i = 0; i < c.frames; i++) {
    const { at, heading } = onLand(w, steps(i * CLIP_S / c.frames)), s = Math.sin(-heading / 2), k = Math.cos(-heading / 2), co = Math.cos(heading), si = Math.sin(heading);
    for (let b = 0; b < c.bones; b++) {
      const o = (i * c.bones + b) * BONE, x = unpack(words[o]!, 0), y = unpack(words[o]!, 16), z = unpack(words[o + 1]!, 0), q = unpack(words[o + 1]!, 16), tx = f[o + 2]! - at[0], ty = f[o + 3]! - at[1];
      words[o] = pack(k * x - s * y, k * y + s * x); words[o + 1] = pack(k * z + s * q, k * q - s * z); f[o + 2] = co * tx + si * ty; f[o + 3] = co * ty - si * tx;
    }
  }
  return { ...c, words, reachM: 0 };
}
const kept = new Map<string, { path: Path; clip: Clip }>();
export function roundFor(a: Living): { path: Path; clip: Clip } {
  const key = JSON.stringify(a), had = kept.get(key); if (had) return had;
  const c = clip(a.who, a.gravity, a.day, HZ), path = pathOf(c), made = { path, clip: onWay(c, path) };
  kept.set(key, made); if (kept.size > 8) kept.delete(kept.keys().next().value!);
  return made;
}
