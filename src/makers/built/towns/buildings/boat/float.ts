// source: cloud/buildings 18d744f11 buildings/boat/float.ts
import { wavesOf } from '../../../made/core.ts';
import { GRAVITY_M_S2, RHO } from '../../../kit/float';
export { GRAVITY_M_S2, RHO, draughtOf, wetted, total, rest, type Mass, type Pose, type Bath, type Body } from '../../../kit/float';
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
