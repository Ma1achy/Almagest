// source: cloud/buildings 18d744f11 buildings/boat/float.ts
import { wavesOf } from '../../../made/core.ts';
import { type Vector3 } from '../../architecture/buildings/solid.ts';
export const RHO = 1025, GRAVITY_M_S2 = 9.81;
export interface Mass { m: number; at: Vector3; name: string }
export interface Pose { z: number; trim: number; heel: number }
export interface Body { stations: { x: number; p: [number, number][] }[] }
const cut = (p: [number, number][], h: (y: number) => number): [number, number, number] => {
  let a = 0, cy = 0, cz = 0; const q: [number, number][] = [];
  for (let i = 0; i < p.length; i++) {
    const s = p[i]!, t = p[(i + 1) % p.length]!, ds = h(s[0]) - s[1], dt = h(t[0]) - t[1];
    if (ds >= 0) q.push(s);
    if (ds * dt < 0) { const k = ds / (ds - dt); q.push([s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k]); }
  }
  for (let i = 0; i < q.length; i++) {
    const s = q[i]!, t = q[(i + 1) % q.length]!, c = s[0] * t[1] - t[0] * s[1];
    a += c / 2; cy += (s[0] + t[0]) * c / 6; cz += (s[1] + t[1]) * c / 6;
  }
  return Math.abs(a) < 1e-12 ? [0, 0, 0] : [Math.abs(a), cy / a, cz / a];
};
export function wetted(b: Body, o: Pose): { V: number; at: Vector3 } {
  let V = 0, X = 0, Y = 0, Z = 0; const S = b.stations, tt = Math.tan(o.trim), th = Math.tan(o.heel);
  const A = S.map(s => cut(s.p, y => -o.z / Math.cos(o.trim) / Math.cos(o.heel) - s.x * tt - y * th));
  for (let i = 0; i + 1 < S.length; i++) {
    const d = Math.abs(S[i + 1]!.x - S[i]!.x) / 2;
    for (const j of [i, i + 1]) { const [a, y, z] = A[j]!; V += a * d; X += a * d * S[j]!.x; Y += a * d * y; Z += a * d * z; }
  }
  return V > 0 ? { V, at: [X / V, Y / V, Z / V] } : { V: 0, at: [0, 0, 0] };
}
export const total = (m: Mass[]): { m: number; at: Vector3 } => {
  const M = m.reduce((a, q) => a + q.m, 0);
  return { m: M, at: [0, 1, 2].map(i => m.reduce((a, q) => a + q.m * q.at[i]!, 0) / M) as Vector3 };
};
function off(b: Body, w: { m: number; at: Vector3 }, o: Pose, push: number): [number, number, number] {
  const u = wetted(b, o), ct = Math.cos(o.trim), st = Math.sin(o.trim), ch = Math.cos(o.heel), sh = Math.sin(o.heel);
  const d: Vector3 = [u.at[0] - w.at[0], u.at[1] - w.at[1], u.at[2] - w.at[2]];
  const along = d[0] * ct - d[2] * st, across = d[1] * ch - d[2] * sh;
  return [(u.V * RHO - w.m) / w.m, along, across + push / (w.m * GRAVITY_M_S2)];
}
export function rest(b: Body, mass: Mass[], push = 0): Pose & { sinks: boolean; GM: number; mass: number } {
  const w = total(mass), o: Pose = { z: 0, trim: 0, heel: 0 }, zs = b.stations.flatMap(s => s.p.map(p => p[1]));
  const lo = -Math.max(...zs), hi = -Math.min(...zs); let a = lo, c = hi;
  for (let i = 0; i < 40; i++) { const m = (a + c) / 2; if (wetted(b, { z: m, trim: 0, heel: 0 }).V * RHO > w.m) a = m; else c = m; }
  o.z = (a + c) / 2; const sinks = o.z < lo + 1e-3;
  for (let k = 0; k < 40 && !sinks; k++) {
    const f = off(b, w, o, push), e = 1e-4;
    const J = (['z', 'trim', 'heel'] as const).map(n => {
      const q = { ...o, [n]: o[n] + e }, g = off(b, w, q, push);
      return g.map((v, i) => (v - f[i]!) / e);
    });
    const M = [0, 1, 2].map(r => [J[0]![r]!, J[1]![r]!, J[2]![r]!, -f[r]!]);
    for (let i = 0; i < 3; i++) {
      let p = i; for (let r = i; r < 3; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[p]![i]!)) p = r;
      [M[i], M[p]] = [M[p]!, M[i]!]; const d = M[i]![i]! || 1e-9;
      for (let r = 0; r < 3; r++) if (r !== i) { const q = M[r]![i]! / d; for (let c2 = i; c2 < 4; c2++) M[r]![c2]! -= q * M[i]![c2]!; }
    }
    const s = [0, 1, 2].map(i => M[i]![3]! / (M[i]![i]! || 1e-9));
    const lim = Math.min(1, 0.2 / Math.max(1e-9, Math.abs(s[1]!)), 0.2 / Math.max(1e-9, Math.abs(s[2]!)), 0.5 * (hi - lo) / Math.max(1e-9, Math.abs(s[0]!)));
    o.z += s[0]! * lim; o.trim += s[1]! * lim; o.heel += s[2]! * lim;
    if (Math.abs(s[0]!) + Math.abs(s[1]!) + Math.abs(s[2]!) < 1e-7) break;
  }
  const e = 0.01, r0 = off(b, w, o, push)[2], r1 = off(b, w, { ...o, heel: o.heel + e }, push)[2];
  return { ...o, sinks, GM: (r1 - r0) / e * -1, mass: w.m };
}
export interface Sea { hs: number; kp: number; w: Float64Array; fine: number }
export interface SeaState { wind: number; fetch: number; hours?: number; depth?: number; to: number; seed: number; swell?: [number, number, number][] }
export function sea(s: SeaState): Sea {
  const out = wavesOf([s.wind, s.fetch, s.hours ?? 48, s.depth ?? 1e9, s.to, s.seed, ...(s.swell ?? []).flat()]).trim().split('\n');
  const [hs, kp, fine] = out[0]!.split(' ').map(Number);
  return { hs: hs!, kp: kp!, fine: fine!, w: Float64Array.from(out.slice(1).flatMap(l => l.split(' ').map(Number))) };
}
export const still: Sea = { hs: 0, kp: 1, w: new Float64Array(0), fine: 1e-4 };
export function surface(S: Sea, x: number, y: number, t: number, min = 0): { x: number; y: number; z: number; sx: number; sy: number } {
  let X = 0, Y = 0, z = 0, sx = 0, sy = 0; const w = S.w;
  for (let i = 0; i < w.length; i += 5) {
    const kx = w[i]!, ky = w[i + 1]!, k = Math.hypot(kx, ky), l = 2 * Math.PI / k; if (l < min) continue;
    const f = min > 0 ? Math.min(1, l / min - 1) : 1, p = kx * x + ky * y - w[i + 2]! * t + w[i + 4]!;
    const a = w[i + 3]! * f, c = Math.cos(p) * a, s = Math.sin(p) * a, q = 0.8 / (1 + k * 0.35);
    z += c; X -= q * kx / k * s; Y -= q * ky / k * s; sx -= kx * s; sy -= ky * s;
  }
  return { x: x + X, y: y + Y, z, sx, sy };
}
export interface Craft { L: number; B: number; T: number; mass: number; GM: number; damp?: [number, number] }
// source: FAO rule 0.8 B / sqrt(GM) (s)
export const periods = (c: Craft): { heave: number; pitch: number; roll: number } => {
  const aw = 0.72 * c.L * c.B, added = 1.9, heave = 2 * Math.PI * Math.sqrt(c.mass * added / (RHO * GRAVITY_M_S2 * aw));
  return { heave, pitch: heave * 0.95, roll: 0.8 * c.B / Math.sqrt(Math.max(0.05, c.GM)) };
};
export function ride(
  S: Sea, c: Craft, x: number, y: number, yaw: number, U: number, t: number,
): { heave: number; pitch: number; roll: number; surge: number; sway: number } {
  const P = periods(c), [dz, dr] = c.damp ?? [0.35, 0.08], cs = Math.cos(yaw), sn = Math.sin(yaw), w = S.w;
  let heave = 0, pitch = 0, roll = 0, surge = 0, sway = 0;
  const sinc = (a: number) => Math.abs(a) < 1e-3 ? 1 : Math.sin(a) / a;
  for (let i = 0; i < w.length; i += 5) {
    const kx = w[i]!, ky = w[i + 1]!, k = Math.hypot(kx, ky), kl = kx * cs + ky * sn, kb = -kx * sn + ky * cs;
    const we = w[i + 2]! - kl * U, a = w[i + 3]!, ph = kx * x + ky * y - w[i + 2]! * t + w[i + 4]!;
    const sm = Math.exp(-k * c.T * 0.6) * sinc(kb * c.B / 2.6), s0 = sinc(kl * c.L / 2.3), u = kl * c.L / 2.3;
    const s1 = Math.abs(u) < 1e-3 ? 1 : 3 * (Math.sin(u) / u - Math.cos(u)) / (u * u);
    const H = (T: number, z: number): [number, number] => {
      const r = Math.abs(we) * T / (2 * Math.PI), re = 1 - r * r, im = -2 * z * r, d = re * re + im * im;
      return [re / d, -im / d * Math.sign(we)];
    };
    const [hr, hi] = H(P.heave, dz), [pr, pi] = H(P.pitch, dz), [rr, ri] = H(P.roll, dr);
    const cp = Math.cos(ph) * a, sp = Math.sin(ph) * a;
    heave += sm * s0 * (hr * cp - hi * sp); pitch += -sm * s1 * kl * (pr * sp + pi * cp);
    roll += -sm * s0 * kb * (rr * sp + ri * cp); surge -= 0.8 * kl / k * s0 * sm * sp; sway -= 0.8 * kb / k * s0 * sm * sp;
  }
  return { heave, pitch, roll: Math.max(-0.6, Math.min(0.6, roll)), surge, sway };
}
export function lie(o: { above: number; below: number; windage: number; keel: number }, windV: [number, number], tideV: [number, number]): number {
  const polar = (q: [number, number]): [number, number] => [Math.hypot(q[0], q[1]), Math.atan2(q[1], q[0])];
  const wind = polar(windV), tide = polar(tideV);
  const N = (yaw: number) => {
    let n = 0, X = 0, Y = 0;
    for (const [v, d, rho, area, c] of [[wind[0], wind[1], 1.22, o.above, o.windage], [tide[0], tide[1], RHO, o.below, o.keel]] as const) {
      const a = d - yaw, f = 0.5 * rho * area * v * v, fy = f * Math.sin(a) * 1.1, fx = f * Math.cos(a) * 0.12;
      const arm = 0.5 - c + 0.12 * Math.cos(a); X += fx; Y += fy; n -= fy * arm;
    }
    void X; void Y; return n;
  };
  let best = 0, bv = Infinity;
  for (let i = 0; i < 720; i++) {
    const y = i / 720 * 2 * Math.PI, a = N(y - 0.005), b = N(y + 0.005);
    if (a > 0 && b <= 0 || a >= 0 && b < 0) { const v = b - a; if (v < bv) { bv = v; best = y; } }
  }
  return best;
}
