import { starGradientNoise as starNoise, starNoiseVector as noise3, supergranuleWall as starWall } from '../../../makers/cosmos/magnetism/star/cells';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { starField, type StarField } from '../../../makers/cosmos/magnetism/star/law';

export { starNoise, starWall };
export function starNetwork(n: Vector3, sharp: number, seed: number, size: number, hours: number): number {
  const p = n.map(x => x / size) as Vector3, a = noise3(p, 1.3, seed + 21), b = noise3(p, 4.1, seed + 22), q = p.map((x, i) => .8 * (x + .22 * a[i]! + .07 * b[i]!));
  return Math.exp(-((Math.max(starWall(q[0]!, q[1]!, q[2]!, seed + 23, hours / 30), 0) / sharp) ** 2)) * Math.min(Math.max(.55 + .55 * starNoise(p[0] * 3, p[1] * 3, p[2] * 3, seed + 24), 0), 1);
}

export { starField };
export type { StarField };
/** The level field of the low canopy, G: that of the regions and that of the quiet network. Twin of `hy_canopy` in star-hydrogen.wgsl. `net`: strength of the network, G. */
export function starCanopy(f: StarField, n: Vector3, h: number, seed: number, size: number, net: number): Vector3 {
  const b = starField(f, n.map(x => x * (1 + h)) as Vector3), k = 1 / (size * 1.15), s = seed + 211, w = noise3(n, k * .45, s + 9), N = n.map((x, i) => x * k + .35 * w[i]!) as Vector3, e = .06, up: Vector3 = Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const c0: Vector3 = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]], l = Math.hypot(...c0), a = c0.map(x => x / l) as Vector3, c: Vector3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const rough = (t: number, v: Vector3) => { const x = N[0] + t * v[0], y = N[1] + t * v[1], z = N[2] + t * v[2]; return (starNoise(x, y, z, s) + .3 * starNoise(x * 2.03 + 17.1, y * 2.03 + 5.3, z * 2.03 + 9.7, s + 101)) / Math.sqrt(1.09); }, f0 = rough(0, a), fa = (rough(e, a) - f0) / e, fc = (rough(e, c) - f0) / e, out = b[0] * n[0] + b[1] * n[1] + b[2] * n[2];
  return [0, 1, 2].map(i => b[i]! - n[i]! * out - net * (a[i]! * fa + c[i]! * fc)) as Vector3;
}
