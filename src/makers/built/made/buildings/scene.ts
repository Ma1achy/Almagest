import { profileMs } from '../../../../core/tape/profile';
// source: cloud/buildings 18d744f11 buildings/scene.ts
import { Mesh, type Scene, UNIT, type Vector3, noise, smooth, scale } from '../living-ground/kit.ts';
import { build as plant, type Placed } from '../living-places/build.ts';
import { country } from '../../../life/flora/sites/causes/land';
import type { Stem } from '../../../life/flora/places/place';
import { BUILDING } from '../architecture/buildings/practice';
import { Hands } from '../architecture/buildings/solid.ts';
import { type Ctx, type Kind, raise } from '../architecture/buildings/kinds.ts';
export interface Site {
  K: Kind; at: [number, number]; turn?: number; years?: number; ctx?: Partial<Ctx>;
  z?: number; apron?: number; blend?: number; grown?: number; more?: (H: Hands, c: { z: number }) => void;
}
type Grow<R> = (p: Placed & { at: Vector3 }) => R;
export interface Scenery extends Omit<Placed, 'extra' | 'at' | 'to' | 'eye' | 'look'> {
  sites: Site[]; eye: [number, number]; look: Vector3; way?: (x: number, y: number) => number;
  extra?: (sc: Scene, z: (x: number, y: number) => number, eye: Vector3, px: (p: Vector3) => number) => void;
  wide?: number; screen?: boolean; sunlit?: boolean; clearing?: number; film?: string[];
}
export function stage(o: Scenery): ReturnType<typeof plant>;
export function stage<R>(o: Scenery, grow: Grow<R>): R;
export function stage(o: Scenery, grow: Grow<unknown> = plant): unknown {
  const wild = country({ ...o.ground, shape: o.ground.shape });
  const S = o.sites.map(s => {
    const t = s.turn ?? 0, c = Math.cos(t), n = Math.sin(t), w = s.K.w, d = s.K.d; let z = s.z;
    if (z === undefined) {
      z = 0;
      for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
        z += wild.high(s.at[0] + c * a * w - n * b * d, s.at[1] + n * a * w + c * b * d, 4) / 9;
      }
    }
    const local = (x: number, y: number): [number, number] => [
      (x - s.at[0]) * c + (y - s.at[1]) * n,
      -(x - s.at[0]) * n + (y - s.at[1]) * c,
    ];
    const out = (x: number, y: number) => { const [u, v] = local(x, y); return Math.hypot(Math.max(0, -u, u - w), Math.max(0, -v, v - d)); };
    return { ...s, z, c, n, out, local };
  });
  const shape = (x: number, y: number): number => {
    let h = o.ground.shape?.(x, y) ?? 0;
    for (const s of S) {
      const q = s.out(x, y), b = s.blend ?? 7;
      if (q < b) { const k = smooth(b, 0.8, q); h += k * (s.z - wild.high(x, y, 0.5)); }
    }
    return h;
  };
  const path = (x: number, y: number): number => {
    let p = o.way?.(x, y) ?? 0;
    for (const s of S) {
      const q = s.out(x, y);
      if (q < 0.05 && !((s.grown ?? 0) > 0.3)) p = 1;
      else p = Math.max(p, smooth(0.02 + (s.apron ?? 0.5) * (1 - (s.grown ?? 0)) * (1 + 0.5 * noise(x * 0.8, y * 0.8, 1, 3)), 0, q));
      for (const d of (s.grown ?? 0) > 0.3 ? [] : s.K.doors) {
        const [u, v] = s.local(x, y), a = Math.cos(d.faces), b = Math.sin(d.faces);
        const l = (u - d.at[0]) * a + (v - d.at[1]) * b;
        const w = Math.abs(-(u - d.at[0]) * b + (v - d.at[1]) * a + 0.35 * Math.sin(l * 0.35));
        if (l > -0.3 && l < 14) p = Math.max(p, smooth(0.95, 0.35, w) * smooth(14, 9, l));
      }
    }
    return p;
  };
  const g = country({ ...o.ground, shape }), ez = g.high(o.eye[0], o.eye[1], 0.1);
  const eye: Vector3 = [o.eye[0], o.eye[1], ez + o.high];
  const dx = o.look[0] - eye[0], dy = o.look[1] - eye[1], dz = ez + o.look[2] - eye[2];
  const fov = o.fov ?? 60, tan = 2 * Math.tan(fov * Math.PI / 360) / (o.wide ?? 1600);
  const px = (p: Vector3) => Math.max(0.3, Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2])) * tan;
  const { sites: _s, way: _w, extra, film: _f, wide: _d, look: _l, eye: _e, ...rest } = o;
  return grow({
    ...rest, eye: o.eye, ground: { ...o.ground, shape }, path, at: eye,
    to: [Math.atan2(dy, dx) * 180 / Math.PI, Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI],
    keep: (s: Stem) => {
      for (const q of S) {
        const ruinInside = (q.grown ?? 0) > 0.3 && s.id % 3 === 0 && q.out(s.x, s.y) < 0.01;
        if (!ruinInside && q.out(s.x, s.y) < (s.bush ? 0.3 + s.R * 0.5 : 0.8 + s.R * 0.55)) return false;
      }
      if ((o.way?.(s.x, s.y) ?? 0) > 0.05) return false;
      if (!o.screen) {
        const vx = o.look[0] - eye[0], vy = o.look[1] - eye[1], L2 = vx * vx + vy * vy;
        const t = ((s.x - eye[0]) * vx + (s.y - eye[1]) * vy) / L2, L = Math.sqrt(L2);
        const e = Math.abs((s.x - eye[0]) * vy - (s.y - eye[1]) * vx) / L;
        if (t > -0.1 && t < 1 && e < s.R + 1 + t * L * Math.tan(fov * Math.PI / 360) * (o.clearing ?? 0.8)) return false;
      }
      const sun = (o.view as { sun?: number[] })?.sun, q = S[0];
      if (sun && q && o.sunlit !== false) {
        const a = sun[0]! * Math.PI / 180;
        const cx = q.at[0] + q.c * q.K.w / 2 - q.n * q.K.d / 2, cy = q.at[1] + q.n * q.K.w / 2 + q.c * q.K.d / 2;
        const l = (s.x - cx) * Math.cos(a) + (s.y - cy) * Math.sin(a), e = Math.abs((s.x - cx) * Math.sin(a) - (s.y - cy) * Math.cos(a));
        if (l > 0 && l < s.S.H * s.age ** 0.5 / Math.tan(sun[1]! * Math.PI / 180) && e < (q.K.w + q.K.d) * 0.5 + s.R) return false;
      }
      return o.keep?.(s) ?? true;
    },
    extra: sc => {
      for (const s of S) {
        const back = (p: Vector3): Vector3 => [s.at[0] + s.c * p[0] - s.n * p[1], s.at[1] + s.n * p[0] + s.c * p[1], s.z + p[2]];
        const H = new Hands(sc, s.K.seed, p => px(back(p)), BUILDING), t0 = profileMs();
        raise(H, s.K, { years: s.years ?? 60, ...s.ctx, ground: (x, y) => { const p = back([x, y, 0]); return g.high(p[0], p[1], 0.6) - s.z; } });
        s.more?.(H, { z: s.z }); sc.put(sc.single(H.M), [s.c, -s.n, 0, s.at[0], s.n, s.c, 0, s.at[1], 0, 0, 1, s.z]);
        console.log(s.K.name, H.M.nt, 'triangles', profileMs() - t0, 'ms');
      }
      extra?.(sc, (x, y) => g.high(x, y, 0.3), eye, px);
    },
  });
}
export function paved(
  sc: Scene, z: (x: number, y: number) => number, a: [number, number], b: [number, number],
  w: number, name: string, px: (p: Vector3) => number, o: { crown?: number; kerb?: string; lift?: number; seed?: number } = {},
): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), X = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], N = [-X[1]!, X[0]!];
  const H = new Hands(sc, o.seed ?? 5, px, BUILDING), cr = o.crown ?? 0.06, li = o.lift ?? 0.03;
  const at = (u: number, v: number, d: number): Vector3 => {
    const t = u - w / 2, x = a[0] + X[0]! * v + N[0]! * -t, y = a[1] + X[1]! * v + N[1]! * -t;
    return [x, y, z(x, y) + li + cr * (1 - (2 * t / w) ** 2) + 0.012 * noise(x * 0.7, y * 0.7, 1, 4) + d];
  };
  const seg = 12;
  for (let v = 0; v < L; v += seg) {
    const f = { at, v0: v, v1: Math.min(L, v + seg), span: (): [number, number][] => [[0, w]], holes: [], corner: [false, false] as [boolean, boolean], long: w };
    if (name === 'asphalt') H.sheet(f, 0, H.mat(name), { cell: 0.5, vary: 0.12 }); else H.lay(f, name, {});
  }
  if (o.kerb) {
    for (const s of [0, w]) for (let v = 0; v < L; v += 0.9) {
      H.block(at(s, v + 0.45, 0.03), [0.44, 0.075, 0.12], o.kerb, { x: [X[0]!, X[1]!, 0], bevel: 0.02 });
    }
  }
  sc.put(sc.single(H.M), UNIT);
}
void scale; void Mesh;
