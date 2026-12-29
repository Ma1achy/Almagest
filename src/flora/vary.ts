/**
 * What makes one tree unlike the next of the same grown form: its own number, 1 to 65535. No mesh is grown or kept for it, and the near tree and the far wood, which have the same number, are the same tree.
 * 0: the form as it was grown, for places whose trees are accepted. The same function stands in vary.wgsl; a test holds the two together (tests/unit/vary.test.ts).
 *
 * Whole boughs are moved, each about the stem: swung to one side, lifted or let down, and up to a quarter longer or shorter. Which boughs, and how far, goes smoothly round the tree and up it, some five to a
 * round, so that the crown stays as round as it grew. Height changes by a tenth at most. Nothing here leans: that comes from slope, wind and kind (`Lean`), not from chance.
 */
type V3 = readonly [number, number, number];
/** Radius and height of the form, m. */
export interface Frame { R: number; H: number }
/** How far the top of a tree stands from over its foot, as a share of its height, on the form's own axes. */
export type Lean = readonly [number, number];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The k-th chance of a number, 0 to 1: whole numbers under 2^24, the same in the shader. */
export const chance = (n: number, k: number): number => ((n * (2 * k + 3) + 7919 * k) % 65521 * 251 + 4093) % 65521 / 65521;
/** The number of a stem: 1 to 65535. */
export const numberOf = (id: number): number => { let x = id >>> 0; x = Math.imul(x ^ x >>> 15, 0x2c1b3c6d); x = Math.imul(x ^ x >>> 12, 0x297a2d39); return ((x ^ x >>> 15) >>> 0) % 65535 + 1; };
/** Share of its leaves that a tree bears. */
export const density = (n: number): number => n ? 0.76 + 0.24 * chance(n, 1) : 1;
/** Top broken off: about one tree in three hundred, of those old enough. */
export const topless = (n: number): boolean => n > 0 && chance(n, 13) < 1 / 300;
/** A tree's number and lean in one word, as both shaders read it: the lean in thousandths of its height, 127 at most. */
export const packed = (n: number, [x, y]: Lean = [0, 0]): number => { const b = (v: number) => Math.min(255, Math.max(1, Math.round(1000 * v) + 128)); return n ? (n | b(x) << 16 | b(y) << 24) >>> 0 : 0; };
export const numberIn = (what: number): number => what & 0xffff;
export const leanIn = (what: number): Lean => what ? [((what >>> 16 & 255) - 128) / 1000, ((what >>> 24) - 128) / 1000] : [0, 0];
/** No point of a form stands farther from its foot than this many times as far as it did. */
export const FARTHEST = 1.45;
const TAU = 2 * Math.PI, times = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
/** How far the crown is turned at a height, radians: for what has a side. The swing of single boughs is left out. */
export const turnAt = (n: number, z: number, f: Frame): number => n ? 0.5 * (chance(n, 2) - 0.5) * Math.min(1.2, Math.max(0, z / f.H)) : 0;
export function vary(p: V3, n: number, f: Frame, lean: Lean = [0, 0]): [number, number, number] {
  if (!n) return [p[0], p[1], p[2]];
  const R = Math.max(f.R, 0.15 * f.H), h = Math.min(1.2, Math.max(0, p[2] / f.H)), r = Math.hypot(p[0], p[1]), one: [number, number] = r > 1e-6 ? [p[0] / r, p[1] / r] : [1, 0], two = times(one, one), three = times(two, one), five = times(three, two);
  // The stem stays where it is; a bough is moved the more the farther out.
  const out = smooth(0.03, 0.35, r / R), wave = (z: readonly [number, number], k: number, up: number) => { const a = TAU * chance(n, k) + up * h; return z[0] * Math.cos(a) + z[1] * Math.sin(a); };
  const reach = 1 + out * (0.08 * (chance(n, 3) - 0.5) + 0.05 * wave(one, 4, 1.5) + 0.07 * wave(three, 5, -6) + 0.09 * wave(five, 6, 9));
  const swing = turnAt(n, p[2], f) + out * (0.12 * wave(two, 7, 5) + 0.13 * wave(five, 8, -8)), c = Math.cos(swing), s = Math.sin(swing);
  const lift = r * out * smooth(0.06, 0.25, h) * (0.12 * (chance(n, 9) - 0.5) + 0.1 * wave(two, 10, -4) + 0.11 * wave(five, 11, 7)), x = p[0] * reach, y = p[1] * reach;
  return [x * c - y * s + lean[0] * f.H * h * h, x * s + y * c + lean[1] * f.H * h * h, p[2] * (1 + 0.2 * (chance(n, 12) - 0.5)) + lift];
}
/** How much a kind gives to slope and wind: spires grow straight up whatever stands about them. */
export const yields = (S: { form: string }): number => S.form === 'whorl' ? 0.12 : 1;
