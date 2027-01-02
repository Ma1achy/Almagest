// source: cloud/buildings 18d744f11 buildings/boat/afloat.ts
import { Mesh, Scene, UNIT, type Vector3, cross, noise, smooth, sub, unit } from '../../ground/kit.ts';
import { BUILDING } from '../../architecture/buildings/practice';
import { Hands } from '../../architecture/buildings/solid.ts';
import { wearOf } from '../../architecture/buildings/house/age.ts';
import { BOATS, type Boat } from './boats.ts';
import { type Sea, lie, rest, ride, surface } from './float.ts';
import { apparent, trim } from './rig.ts';
export interface Placed {
  kind: string; seed: number; x: number; y: number; yaw?: number; speed?: number; load?: number;
  set?: number; lost?: number; ribsLost?: number; aground?: { z: number; heel: number; trim: number };
}
export interface World { sea: Sea; wind: [number, number]; tide: [number, number]; t: number; eye: Vector3; pxAt: number }
interface Afloat {
  b: Boat; m: number[]; inv: (p: Vector3) => Vector3; pose: { z: number; trim: number; heel: number };
  yaw: number; at: Vector3; speed: number; outline: [number, number][]; p: Placed;
}
export const rotated = (yaw: number, trim: number, heel: number): [Vector3, Vector3, Vector3] => {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(trim), st = Math.sin(trim), ch = Math.cos(heel), sh = Math.sin(heel);
  const X: Vector3 = [cy * ct, sy * ct, st], Y0 = [-sy, cy, 0], Z0 = [-cy * st, -sy * st, ct];
  return [X, Y0.map((v, i) => v * ch + Z0[i]! * sh) as Vector3, Z0.map((v, i) => v * ch - Y0[i]! * sh) as Vector3];
};
const kept = new WeakMap<Scene, Map<string, { obj: number; mesh: Mesh; key: string }>>();
export function launch(sc: Scene, W: World, p: Placed): Afloat {
  const b = BOATS[p.kind]!(p.seed, p.load), U = p.speed ?? 0;
  const yaw0 = p.yaw ?? lie(b.side, W.wind, W.tide) + 0.06 * Math.sin(W.t * 0.13 + p.seed);
  const wl = { to: Math.atan2(W.wind[1], W.wind[0]) - yaw0, v: Math.hypot(...W.wind) }, a = apparent(wl, U), S = trim(a);
  let pose: { z: number; trim: number; heel: number } = b.pose; const set = p.set ?? 1;
  if (b.canvas > 10 && set && !p.aground) {
    const reef = a.v > 13 ? 0.6 : a.v > 9 ? 0.78 : 1;
    pose = rest(b.body, [...b.mass, { m: 1, at: [0, 0, 1], name: '' }],
      -S.push[1] * b.canvas * reef * set * (b.ce + b.draught * 0.5) * 0.9);
    if (Math.abs(pose.heel) > 0.45) pose.heel = Math.sign(pose.heel) * 0.45;
  }
  if (p.aground) pose = p.aground;
  const m = p.aground ? { heave: 0, pitch: 0, roll: 0, surge: 0, sway: 0 }
    : ride(W.sea, { L: b.lines.L, B: b.lines.B, T: b.draught, mass: b.pose.mass, GM: b.pose.GM, damp: [0.4, b.canvas > 10 && set ? 0.35 : 0.12] },
      p.x, p.y, yaw0, U, W.t);
  const R = rotated(yaw0, pose.trim + m.pitch, pose.heel + m.roll), c = Math.cos(yaw0), s = Math.sin(yaw0);
  const at: Vector3 = [p.x + c * m.surge - s * m.sway, p.y + s * m.surge + c * m.sway, pose.z + m.heave];
  const M = [R[0]![0]!, R[1]![0]!, R[2]![0]!, at[0], R[0]![1]!, R[1]![1]!, R[2]![1]!, at[1], R[0]![2]!, R[1]![2]!, R[2]![2]!, at[2]];
  const inv = (q: Vector3): Vector3 => {
    const d = sub(q, at);
    return [0, 1, 2].map(i => d[0] * R[i]![0]! + d[1] * R[i]![1]! + d[2] * R[i]![2]!) as Vector3;
  };
  const eyeIn = inv(W.eye), moving = b.canvas > 0;
  const key = [p.seed, p.load, p.lost, p.ribsLost, set, ...eyeIn, W.pxAt, ...(moving ? [W.t, a.to, a.v] : [])].join();
  let scene = kept.get(sc);
  if (!scene) kept.set(sc, scene = new Map());
  const location = [p.kind, p.x, p.y].join();
  const old = scene.get(location);
  let obj: number;
  if (old?.key === key && sc.mesh[sc.obj[old.obj]?.[0]?.mesh ?? -1] === old.mesh) obj = old.obj;
  else {
    const H = new Hands(sc, p.seed, q => Math.max(0.6, Math.hypot(q[0] - eyeIn[0], q[1] - eyeIn[1], q[2] - eyeIn[2])) * W.pxAt, BUILDING);
    const wz = b.draught;
    const drips = [-0.8, -0.5, -0.2, 0.1, 0.4, 0.7, 0.9].flatMap(q => [-1, 1].map(sd => ({
      p: [q * b.lines.L / 2, sd * b.lines.B * 0.48, b.lines.D * 0.97] as Vector3,
      w: b.lines.B * 0.16 + 0.1, long: b.lines.D * 0.6, k: 1.0,
    })));
    const plain = wearOf({ years: 22 + (p.lost ?? 0) * 200, wet: 0.5, soot: 0.12, shade: [0, 1, 0], ground: () => -50, seed: p.seed, drips });
    H.wear = (q, n) => {
      const w = plain(q, n), d = q[2] - wz, side = Math.abs(n[2]) < 0.75 && q[2] < b.lines.D;
      if (side && !p.lost) {
        const g = smooth(0.10, 0.0, Math.abs(d - 0.02)) * (0.6 + 0.4 * noise(q[0] * 3, q[2] * 3, 1, 5)) * Math.min(1, b.lines.L / 9);
        w.k = [w.k[0] * (1 - 0.55 * g), w.k[1] * (1 - 0.35 * g), w.k[2] * (1 - 0.6 * g)];
        if (d < 0.25 * b.lines.D * 0.3 && d > 0) w.k = [w.k[0] * 0.86, w.k[1] * 0.86, w.k[2] * 0.86];
      }
      return w;
    };
    b.make(H, { wind: a, t: W.t, lost: p.lost ?? 0, ribsLost: p.ribsLost ?? 0, seed: p.seed, set });
    obj = sc.single(H.M); scene.set(location, { obj, mesh: H.M, key });
  }
  sc.put(obj, M); return { b, m: M, inv, pose, yaw: yaw0, at, speed: U, outline: b.outline(pose), p };
}
const inside = (o: [number, number][], x: number, y: number): number => {
  let c = false, d = 1e9;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i]!, [xj, yj] = o[j]!;
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    const l = (xj - xi) ** 2 + (yj - yi) ** 2;
    const t = l ? Math.max(0, Math.min(1, ((x - xi) * (xj - xi) + (y - yi) * (yj - yi)) / l)) : 0;
    d = Math.min(d, Math.hypot(x - xi - t * (xj - xi), y - yi - t * (yj - yi)));
  }
  return c ? d : -d;
};
export function water(
  sc: Scene, W: World, fleet: Afloat[],
  o: { dir: number; half: number; r1: number; rings?: number; spokes?: number; r0?: number; body?: Vector3; loss?: Vector3; bed?: (x: number, y: number) => number; wave?: number },
): number {
  const M = new Mesh();
  const mat = sc.material('sea', () => ({
    kind: 3, refl: o.body ?? [0.0045, 0.0185, 0.0235], tran: o.loss ?? [0.42, 0.115, 0.095],
    bump: o.wave ?? Math.min(0.05, 0.6 * Math.sqrt(W.sea.fine)),
  }));
  const nr = o.rings ?? 760, na = o.spokes ?? 900, r0 = o.r0 ?? Math.max(0.4, W.eye[2] * 0.6);
  const k = Math.log(o.r1 / r0) / nr, w = na + 1, X = new Float64Array(3 * w * (nr + 1)), F = new Float32Array(w * (nr + 1)), S = W.sea;
  for (let j = 0; j <= nr; j++) {
    const r = r0 * Math.exp(k * j), cell = Math.max(r * k, r * 2 * o.half / na);
    for (let i = 0; i <= na; i++) {
      const a = o.dir - o.half + 2 * o.half * i / na, x0 = W.eye[0] + r * Math.cos(a), y0 = W.eye[1] + r * Math.sin(a);
      const q = surface(S, x0, y0, W.t, cell * 2.6), p = 3 * (j * w + i); let z = q.z, foam = 0;
      const steep = Math.hypot(q.sx, q.sy);
      foam = smooth(0.36, 0.60, steep * (S.hs > 0.25 ? 1 : 0) + 0.10 * noise(q.x * 0.7, q.y * 0.7, 1, 4))
        * smooth(1.2, 0.15, cell) * smooth(6, 10, Math.hypot(...W.wind)) * (0.55 + 0.45 * noise(q.x * 6, q.y * 6, 2, 5));
      for (const f of fleet) {
        const L = f.b.lines.L, dx = q.x - f.at[0], dy = q.y - f.at[1], c = Math.cos(f.yaw), s = Math.sin(f.yaw);
        const u = dx * c + dy * s, v = -dx * s + dy * c;
        if (u > L * 0.75 || u < -L * 7 || Math.abs(v) > L * 2.4) continue;
        if (Math.abs(u) < L * 0.62 && Math.abs(v) < f.b.lines.B * 0.8) {
          const loc = f.inv([q.x, q.y, z]);
          const d = !f.b.halfWidthM ? inside(f.outline, loc[0], loc[1]) : (() => {
            const hw = f.b.halfWidthM(loc[0], loc[2]);
            return hw > 0 ? hw - Math.abs(loc[1])
              : Math.max(-1, -Math.hypot(Math.max(0, Math.abs(loc[0]) - L * 0.47), Math.max(0, Math.abs(loc[1]) - f.b.lines.B * 0.4)) - 0.02);
          })();
          if (d > Math.min(cell * 1.3, f.b.lines.B * 0.06) + 0.01) z -= Math.min(f.b.draught + 0.8 + f.b.lines.B * 0.05, d * 30);
          else if (d > -0.35 * Math.min(1, L / 8)) {
            const e = 1 + d / (0.35 * Math.min(1, L / 8));
            foam = Math.max(foam, e * e * (0.35 * smooth(0.05, 0.35, S.hs) + 0.8 * smooth(0.8, 3, f.speed))
              * smooth(-0.35, 0.55, noise(q.x * 3.1, q.y * 3.1, W.t * 0.5, 6) + noise(q.x * 9, q.y * 9, W.t * 0.9, 7) * 0.6));
          }
        }
        if (f.speed > 0.3) {
          const g = 9.81, U = f.speed, bx = L * 0.46 - u;
          if (bx > 0) {
            /* source: Kelvin wake angle/wavelength; shape ESTIMATE */
            const l = 2 * Math.PI * U * U / g, ay = Math.abs(v), wedge = bx * 0.354;
            const e = smooth(wedge * 1.08 + 0.3, wedge * 0.8, ay);
            const amp = 0.045 * U * U / g * Math.min(1, 6 * f.b.lines.B * f.b.draught / (l * l) + 0.35) * Math.exp(-bx / (L * 4)) / Math.sqrt(1 + bx / l);
            const cusp = Math.exp(-(((ay - wedge * 0.93) / (0.10 * bx + 0.35)) ** 2));
            if (cell * 3 < l) z += amp * (0.5 * e * Math.cos(2 * Math.PI * bx / l) + 1.6 * cusp * Math.cos(2 * Math.PI * (bx * 0.816 + ay * 0.577) / (l * 0.667)));
            foam = Math.max(foam, smooth(1.2, 3.5, U) * Math.exp(-(((ay - f.b.lines.B * 0.42 - bx * 0.10) / (0.10 + 0.03 * bx)) ** 2))
              * Math.exp(-bx / (L * 0.8)) * smooth(-0.3, 0.6, noise(q.x * 2.7, q.y * 2.7, W.t * 0.4, 8) + 0.5 * noise(q.x * 8, q.y * 8, 1, 9)));
            const st = -L * 0.48 - u;
            if (st > 0) {
              foam = Math.max(foam, 0.85 * smooth(0.8, 3.5, U) * Math.exp(-((ay / (f.b.lines.B * (0.34 + 0.018 * st))) ** 2))
                * Math.exp(-st / (U * 9)) * smooth(-0.55, 0.45, noise(u * 0.9, v * 2.2, 2, 10) + 0.6 * noise(u * 3.5, v * 5, 3, 11)));
            }
          }
        }
      }
      if (o.bed) {
        const d = z - o.bed(q.x, q.y);
        if (d < 0.5) {
          foam = Math.max(foam, 0.7 * smooth(0.22, 0.02, d)
            * smooth(-0.2, 0.5, noise(q.x * 2, q.y * 2, W.t * 0.2, 12) + 0.5 * noise(q.x * 7, q.y * 7, W.t * 0.3, 13))
            * smooth(0.02, 0.2, S.hs + 0.05));
        }
      }
      X[p] = q.x; X[p + 1] = q.y; X[p + 2] = z - (r > 2500 ? r * r / 1.274e7 : 0); F[j * w + i] = Math.min(1, foam);
    }
  }
  const at = (j: number, i: number): Vector3 => {
    const p = 3 * (Math.max(0, Math.min(nr, j)) * w + Math.max(0, Math.min(na, i)));
    return [X[p]!, X[p + 1]!, X[p + 2]!];
  };
  for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) {
    let n = unit(cross(sub(at(j + 1, i), at(j - 1, i)), sub(at(j, i + 1), at(j, i - 1))));
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    const p = at(j, i); M.vert(p, n, p[0], p[1], [1, 1, 1], 1 - F[j * w + i]!);
  }
  for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) {
    const a = j * w + i; M.tri(a, a + 1, a + w + 1, mat); M.tri(a, a + w + 1, a + w, mat);
  }
  sc.put(sc.single(M), UNIT); return M.nt;
}
