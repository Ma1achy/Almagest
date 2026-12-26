/** Bare rock and bare ground of the old alien worlds as colours for the ground's pages: the twins of `old_face`, `old_rock` and `old_earth` in dress.wgsl (living-ground/draw/src/more.rs, wild-worlds/draw/wild.rs). */
import type { V3 } from './old/living-ground/kit.ts';
const hash = (x: number, y: number, z: number): number => { let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) & 0xffffff) / 8388608 - 1; };
const h1 = (i: number, s: number): number => { let h = Math.imul(i, 0x8da6b343) ^ Math.imul(s, 0xd8163841); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) & 0xffffff) / 16777216; };
/** The old tracer's value noise, -1 to 1 (makers/fauna/cast/core/living-ground/draw/src/m.rs). */
export function drawNoise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), q = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = q(x - i), v = q(y - j), w = q(z - k), l = (a: number, b: number, t: number) => a + (b - a) * t;
  const f = (m: number) => l(l(hash(i, j, m), hash(i + 1, j, m), u), l(hash(i, j + 1, m), hash(i + 1, j + 1, m), u), v);
  return l(f(k), f(k + 1), w);
}
const sat = (x: number) => Math.min(Math.max(x, 0), 1), smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function block(x: number, y: number, s: number): [number, number] {
  const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, o = 0;
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const u = i + p, v = j + q, id = Math.imul(u, 7919) ^ Math.imul(v, 104729), dx = u + 0.1 + 0.8 * h1(id, s) - x, dy = v + 0.1 + 0.8 * h1(id, s + 1) - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; o = h1(id, s + 2); } else if (d < b) b = d; }
  return [Math.sqrt(b) - Math.sqrt(a), o];
}
/** Colour of bare rock at a place, m, for samples `fp` m wide. up: cosine of its face to straight up. */
export function rockColour(s: { a: V3; b: V3; bed: number; stain?: number }, x: number, y: number, z0: number, up: number, fp: number, crust = 0.1): V3 {
  const l = s.bed, n = drawNoise, stain = s.stain ?? 0.5, z = z0 + 0.07 * x - 0.04 * y + 0.55 * l * n(x * 0.16 / l, y * 0.16 / l, z0 * 0.16 / l) + 0.1 * l * n(x * 0.9 / l, y * 0.9 / l, z0 * 0.9 / l), b = z / l + 0.75 * n(0.3, 0.7, z / (2.6 * l)), bed = Math.floor(b), f = b - bed, hard = h1(bed, 5), e = Math.min(f, 1 - f) * l;
  let tone = 0.86 + 0.28 * h1(bed, 3), other = smooth(0.45, 0.8, hard); const w = 0.9 + 0.9 * h1(bed, 7);
  if (fp > l * 0.8) { const k = sat((fp / l - 0.8) * 0.7); tone = tone * (1 - k) + k; other = other * (1 - k) + 0.42 * k; }
  const [ge, gi] = block(x / (l * w) + 0.12 * n(x * 0.8 / l, y * 0.8 / l, z0 * 0.8 / l) + h1(bed, 9) * 50, y / (l * w) + 0.12 * n(x * 0.8 / l + 3, y * 0.8 / l + 9, z0 * 0.8 / l + 1) + 0.3 * z / l, bed & 1023), g = ge * l * w, open = 0.012 * l + fp;
  const dark = Math.min(1, 0.75 * smooth(open * 1.6, 0, g) * (0.35 + 0.65 * h1(Math.trunc(gi * 4096), 11)) + 0.8 * smooth(open * 2, 0, e) * h1(bed, 13)) * sat(1.2 - fp / (0.05 * l)); tone *= 0.92 + 0.16 * gi; tone *= 1 + 0.1 * n(x / (1.7 * l), y / (1.7 * l), z / (0.045 * l)) * sat(1.5 - fp / (0.03 * l));
  for (let k = 1.3 / l, i = 0; i < 5 && 1 / k > 1.4 * fp; i++, k *= 2.17) tone *= 1 + 0.07 * n(x * k + i * 7.1, y * k + 3, z0 * k + 1);
  let c = mix(s.a, s.b, other).map(v => v * tone * (1 - 0.72 * dark)) as V3; const wide = 1 + 0.16 * (n(x * 0.21 / l, y * 0.21 / l, z0 * 0.21 / l) + 0.5 * n(x * 0.77 / l, y * 0.77 / l, z0 * 0.77 / l)), r = 0.55 * smooth(0.15, 0.75, n(x * 0.5 / l + 4, y * 0.5 / l + 1, z0 * 0.5 / l + 8) + 0.35 * n(x * 2.3 / l, y * 2.3 / l, z0 * 2.3 / l));
  c = [c[0] * wide * (1 + 0.28 * r), c[1] * wide, c[2] * wide * (1 - 0.28 * r)];
  const st = n(x * 0.45, y * 0.45, z0 * 0.035) + 0.6 * n(x * 1.5, y * 1.5, z0 * 0.09) + 0.5 * n(x * 0.35, y * 0.35, z0 * 0.35), k = 1 - stain * 0.62 * smooth(0.55, 0.15, Math.abs(up)) * smooth(0.1, 0.75, st); c = c.map(v => v * k) as V3;
  const lk = n(x * 1.9, y * 1.9, z0 * 1.9) + 0.6 * n(x * 5.7, y * 5.7, z0 * 5.7) + 0.4 * n(x * 17, y * 17, z0 * 17), li = 0.7 * smooth(0.35, 0.6, lk + crust - 0.45) * crust * sat(1.2 - fp * 2.5);
  return li > 0 ? mix(c, n(x * 1.1, y * 1.1, z0 * 1.1) > 0.25 ? [0.34, 0.29, 0.13] : [0.29, 0.31, 0.26], li) : c;
}
/** Bare ground: factor on its colour and share of its second tint, of sizes from hills down to a sample of `fp` m. */
export function earthTone(x: number, y: number, z: number, fp0: number): { tone: number; two: number } {
  const fp = Math.max(fp0, 0.002); let l = 2600, tone = 0, two = 0;
  while (l * 0.5 > 400 * Math.max(fp, 0.02) && l > 60) l *= 0.5;
  for (let i = 0; l > 2 * fp && l > 0.012 && i < 13; i++, l *= 0.47) { const a = x / l + i * 3.7, b = y / l + i * 1.3, c = z / l + 5, w = sat(l / (2 * fp) - 1); tone += w * 0.13 * drawNoise(a, b, c); if (i < 6) two += w * 0.5 * drawNoise(a * 0.7 + 9, b * 0.7 + 2, c * 0.7 + 4); }
  return { tone: Math.max(1 + tone, 0.35), two: sat(0.5 + two) };
}
