// source: cloud/giant-descent src/noise.rs, the old maker's own noise, so that the carried laws can be held to its numbers.
import type { Grain } from '../../../../../../src/kinds/land/planet/giants/deep/grain';

function hash(x: number, y: number, z: number, s: number): number {
  let n = (Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  n = Math.imul(n ^ (n >>> 15), 2246822519) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}
const slope = (k: number, x: number, y: number, z: number) =>
  [x + y, y - x, x - y, -x - y, x + z, z - x, x - z, -x - z, y + z, z - y, y - z, -y - z, x + y, z - y, y - x, -y - z][k & 15]!;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function pn(x: number, y: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
  const o = Array.from({ length: 8 }, (_, m) => {
    const d = m & 1, e = m >> 1 & 1, f = m >> 2;
    return slope(hash(i + d, j + e, k + f, s), a - d, b - e, c - f);
  });
  const u = fade(a), v = fade(b), t = fade(c);
  return 3.4 * mix(mix(mix(o[0]!, o[1]!, u), mix(o[2]!, o[3]!, u), v), mix(mix(o[4]!, o[5]!, u), mix(o[6]!, o[7]!, u), v), t);
}

const slice = (salt: number) => (salt % 17) * 0.37 + 0.31;

export function oldGrain(seed: number, x: number, y: number): Grain {
  const at = (px: number, py: number): Grain => ({
    flat: (l, salt, de, dn) => pn((px + de) / l, (py + dn) / l, 0.31, seed + salt),
    plane: (lx, ly, salt, de, dn) => pn((px + de) / lx, (py + dn) / ly, slice(seed + salt), seed + salt),
    solid: (lx, ly, lz, upKm, salt, shear) => pn((px + shear * 0.35 * py) / lx, py / ly, upKm / lz, seed + salt),
    raw: (a, b, c, salt) => pn(a, b, c, salt),
    moved: (de, dn) => at(px + de, py + dn),
  });
  return at(x, y);
}
