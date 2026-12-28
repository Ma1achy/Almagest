import type { Vec3 } from '../records';

export function subVec(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function normVec(v: Vec3): { readonly dir: Vec3; readonly length: number } {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 0 ? { dir: [v[0] / len, v[1] / len, v[2] / len], length: len } : { dir: [0, 0, 1], length: 0 };
}

export function dotVec(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
