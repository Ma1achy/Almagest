import type { Vector3 } from '../vec';

export function packNormal(n: Readonly<Vector3>): number {
  const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]), x = n[0] / l, y = n[1] / l, s = (v: number) => v >= 0 ? 1 : -1;
  const [a, b] = n[2] < 0 ? [(1 - Math.abs(y)) * s(x), (1 - Math.abs(x)) * s(y)] : [x, y], w = (v: number) => Math.round(Math.min(Math.max(v, -1), 1) * 32767) & 0xffff;
  return (w(b) << 16 | w(a)) >>> 0;
}

export function packNormalShare(n: Readonly<Vector3>, share: number): number {
  const way = packNormal(n), short = (v: number) => Math.round((v << 16 >> 16) / 32767 * 2047) & 4095;
  return (short(way) | short(way >>> 16) << 12 | Math.round(255 * Math.min(Math.max(share, 0), 1)) << 24) >>> 0;
}
