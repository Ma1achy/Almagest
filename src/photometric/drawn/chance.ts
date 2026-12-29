/** Numbers that belong to a mark: same name, same number, for ever. */
export const mix = (h: number) => {
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
};
export const name = (a: number, b = 0, c = 0, d = 0) => mix(mix(mix(mix(a | 0) + (b | 0) + 0x9e3779b9 | 0) + (c | 0) + 0x7f4a7c15 | 0) + (d | 0) + 0x94d049bb | 0);
export const unit = (n: number, lane = 0) => (mix(n + Math.imul(lane, 0x9e3779b1) | 0) + 0.5) / 4294967296;
/** Smooth noise along a line, -1 to 1, one value a unit. */
export function noise1(seed: number, x: number) {
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f), a = unit(seed, i), b = unit(seed, i + 1);
  return 2 * (a + (b - a) * s) - 1;
}
export function noise3(seed: number, x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
  const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), r = w * w * (3 - 2 * w), at = (a: number, b: number, c: number) => unit(name(seed, i + a, j + b, k + c));
  const l = (a: number, b: number, q: number) => a + (b - a) * q;
  return 2 * l(l(l(at(0, 0, 0), at(1, 0, 0), s), l(at(0, 1, 0), at(1, 1, 0), s), t), l(l(at(0, 0, 1), at(1, 0, 1), s), l(at(0, 1, 1), at(1, 1, 1), s), t), r) - 1;
}
export function fbm3(seed: number, x: number, y: number, z: number, octaves: number) {
  let sum = 0, a = 1, n = 0;
  for (let i = 0; i < octaves; i++) { sum += a * noise3(seed + i, x, y, z); n += a; a *= .5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; }
  return sum / n;
}
