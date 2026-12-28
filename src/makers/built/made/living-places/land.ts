// source: cloud/buildings 18d744f11 living-places/land.ts
import { broken } from '../../../../core/result';
import { mix, smooth } from '../living-ground/kit.ts';
import { landIn } from '../towns/land';

export class Solved {
  n: number;
  p: { half: number; h: Float32Array; a: Float32Array; w: Float32Array; ice: Float32Array }[] = [];
  constructor(name: string) {
    const read = landIn(name);
    if (!read.ok) broken(read.error.message);
    this.n = read.value.n;
    this.p = read.value.p;
  }
  private read(a: Float32Array, half: number, x: number, y: number): number {
    const n = this.n;
    const c = n / (2 * half);
    const u = Math.min(Math.max((x + half) * c - 0.5, 1), n - 3.001);
    const v = Math.min(Math.max((y + half) * c - 0.5, 1), n - 3.001);
    const i = u | 0;
    const j = v | 0;
    const f = u - i;
    const g = v - j;
    const w = (t: number): [number, number, number, number] => [
      (1 - t) ** 3 / 6,
      (3 * t * t * t - 6 * t * t + 4) / 6,
      (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6,
      t * t * t / 6,
    ];
    const X = w(f);
    const Y = w(g);
    let s = 0;
    for (let q = 0; q < 4; q++) {
      const o = (j + q - 1) * n + i - 1;
      s += Y[q]! * (X[0] * a[o]! + X[1] * a[o + 1]! + X[2] * a[o + 2]! + X[3] * a[o + 3]!);
    }
    return s;
  }
  get(k: 'h' | 'a' | 'w' | 'ice', x: number, y: number): number {
    const m = Math.max(Math.abs(x), Math.abs(y));
    let v = 0;
    for (let q = 0; q < this.p.length; q++) {
      const p = this.p[q]!;
      const t = 1 - smooth(0.80, 0.97, m / p.half);
      if (q && t <= 0) break;
      if (t >= 1 && q + 1 < this.p.length && m < this.p[q + 1]!.half * 0.8) continue;
      v = q ? mix(v, this.read(p[k], p.half, x, y), t) : this.read(p[k], p.half, x, y);
    }
    return v;
  }
}

const kept = new Map<string, Solved>();
export const solved = (n: string): Solved => {
  let s = kept.get(n);
  if (!s) {
    s = new Solved(n);
    kept.set(n, s);
  }
  return s;
};
