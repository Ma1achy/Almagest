// source: cloud/buildings 18d744f11 living-places/skin.ts
import { Mesh, Scene, UNIT, type Vector3, cross, sub, unit } from '../living-ground/kit.ts';
export interface Sheet {
  eye: Vector3; dir: number; half: number; r1: number;
  high: (x: number, y: number, fp: number) => number;
  colour: (x: number, y: number, z: number, gx: number, gy: number, fp: number) => Vector3;
  bump?: number; rings?: number; spokes?: number; rough?: number; kind?: string; r0?: number;
}
export function sheet(sc: Scene, o: Sheet): number {
  const lay = (a0: number, a1: number, nr: number, na: number, r0: number, name: string) => {
    const M = new Mesh();
    const mat = sc.material('earth' + (o.bump ?? 0.03) + (o.kind ?? ''), () => ({
      kind: 2, refl: [1, 1, 1], rough: o.rough ?? 0.95, f0: 0.02, bump: o.bump ?? 0.03,
    }));
    const W = na + 1, k = Math.log(o.r1 / r0) / nr, P: Vector3[] = new Array((nr + 1) * W), F = new Float64Array(nr + 1);
    void name;
    for (let j = 0; j <= nr; j++) {
      const r = r0 * Math.exp(k * j); F[j] = Math.max(r * k, 0.4 * r * (a1 - a0) / na);
      for (let i = 0; i <= na; i++) {
        const w = a0 + (a1 - a0) * i / na, x = o.eye[0] + r * Math.cos(w), y = o.eye[1] + r * Math.sin(w);
        P[j * W + i] = [x, y, o.high(x, y, F[j]!) - (r > 3000 ? r * r / 1.274e7 : 0)];
      }
    }
    for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) {
      const p = P[j * W + i]!, A = P[j * W + Math.min(na, i + 1)]!, B = P[j * W + Math.max(0, i - 1)]!;
      const C = P[Math.min(nr, j + 1) * W + i]!, D = P[Math.max(0, j - 1) * W + i]!;
      let n = unit(cross(sub(C, D), sub(A, B))); if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const nz = Math.max(0.05, n[2]);
      M.vert(p, n, p[0], p[1], o.colour(p[0], p[1], p[2], -n[0] / nz, -n[1] / nz, F[j]!));
    }
    for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) {
      const a = j * W + i; M.tri(a, a + 1, a + W + 1, mat); M.tri(a, a + W + 1, a + W, mat);
    }
    sc.put(sc.single(M), UNIT); return M.nt;
  };
  const wide = Math.min(Math.PI, o.half + 0.10);
  let t = lay(o.dir - wide, o.dir + wide, o.rings ?? 820, o.spokes ?? 900, o.r0 ?? 0.25, 'front');
  if (wide < 3.1) t += lay(o.dir + wide, o.dir + 2 * Math.PI - wide, 150, 160, o.r0 ?? 0.25, 'back');
  return t;
}
