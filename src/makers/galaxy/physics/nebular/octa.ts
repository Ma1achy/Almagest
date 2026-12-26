/** The octahedral map of directions that shell maps are laid out on (kinds/remnant/build.wgsl rb_oct, kinds/remnant/march.wgsl). */

/** Unit direction to [0, 1)^2 and back. */
export function octEncode(d: readonly number[]): [number, number] {
  const s = Math.abs(d[0]!) + Math.abs(d[1]!) + Math.abs(d[2]!) || 1e-30;
  let x = d[0]! / s, y = d[1]! / s;
  if (d[2]! < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), b = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; y = b; }
  return [(x + 1) / 2, (y + 1) / 2];
}
export function octDecode(u: number, v: number): [number, number, number] {
  let x = 2 * u - 1, y = 2 * v - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), b = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; y = b; }
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
}
/** Texel across an edge of the octahedral square: the same edge, mirrored. */
export function octWrap(i: number, j: number, n: number): [number, number] {
  if (i < 0) { i = -1 - i; j = n - 1 - j; } else if (i >= n) { i = 2 * n - 1 - i; j = n - 1 - j; }
  if (j < 0) { j = -1 - j; i = n - 1 - i; } else if (j >= n) { j = 2 * n - 1 - j; i = n - 1 - i; }
  return [i, j];
}

