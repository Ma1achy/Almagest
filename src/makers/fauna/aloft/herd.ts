import { sin, cos, rnd } from './maker.ts';

type Kilometres = number;
type Seconds = number;
type Degrees = number;
type MetresPerS = number;
type MetresPerSPerKm = number;
type MetresPerS2 = number;
type KilometresPerS = number;
export interface Animal {
  kind: string;
  seed: number;
  x: Kilometres;
  y: Kilometres;
  z: Kilometres;
  yaw: Degrees;
  pitch: Degrees;
  roll: Degrees;
  size: number;
  t: Seconds;
  wind: [Degrees, Degrees];
  fold: number;
  glow: number;
  id: number;
}
export type Vector3 = [number, number, number];
export interface Wind {
  speed: MetresPerS;
  to: Degrees;
  z0: Kilometres;
  shear: MetresPerSPerKm;
  wave: [lengthKm: Kilometres, heightKm: Kilometres, speedMS: MetresPerS];
}
const DEG_TO_TURNS = 0.017453292519943295 / 6.283185307179586;
export function drift(w: Wind, zKm: Kilometres, tS: Seconds): [Kilometres, Kilometres] {
  const d = (w.speed + w.shear * (zKm - w.z0)) * tS / 1000;
  return [d * sin(w.to * DEG_TO_TURNS), d * cos(w.to * DEG_TO_TURNS)];
}
export function heave(w: Wind, xKm: Kilometres, yKm: Kilometres, tS: Seconds): Kilometres {
  const [l, h, c] = w.wave;
  if (!h) return 0;
  const s = xKm * sin(w.to * DEG_TO_TURNS) + yKm * cos(w.to * DEG_TO_TURNS);
  return h * (sin(s / l - c * tS / 1000 / l) + .3 * sin(2.1 * s / l - 1.7 * c * tS / 1000 / l + .3));
}
export function heading(path: (t: Seconds) => Vector3, tS: Seconds, hS: Seconds = .5): [Degrees, Degrees, MetresPerS] {
  const a = path(tS - hS), b = path(tS + hS);
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = Math.sqrt(dx * dx + dy * dy);
  return [Math.atan2(dx, dy) / 0.017453292519943295, Math.atan2(dz, q) / 0.017453292519943295, Math.sqrt(q * q + dz * dz) / (2 * hS) * 1000];
}
export interface Herd {
  kind: string;
  n: number;
  seed: number;
  at: Vector3;
  way: 'drift' | 'swim' | 'soar' | 'stoop';
  spread: [alongKm: Kilometres, acrossKm: Kilometres, upKm: Kilometres];
  wind: Wind;
  size?: number;
  sorts?: number;
  glow?: number;
  g?: MetresPerS2;
  speed?: KilometresPerS;
  turn?: Kilometres;
  gap?: Kilometres;
  yaw?: Degrees;
  clump?: number;
  thread?: number;
  when?: Seconds;
  to?: Vector3;
}
const seat = (seed: number, i: number): Vector3 => { const f = (a: number) => a - Math.floor(a); return [f(rnd(seed, 1) + (i + 1) * .8191725133961645), f(rnd(seed, 2) + (i + 1) * .6710436067037893), f(rnd(seed, 3) + (i + 1) * .5497004779019703)]; };
export function herd(h: Herd, t: number): Animal[] {
  const o: Animal[] = []; const a = h.wind.to * DEG_TO_TURNS, e: [number, number] = [sin(a), cos(a)], c: [number, number] = [cos(a), -sin(a)]; const nx = h.sorts ?? 6;
  for (let i = 0; i < h.n; i++) {
    const s = seat(h.seed, i); if (h.clump) for (let q = 0; q < 2; q++) { const f = q ? .9 : 1.3; s[q] = s[q]! + h.clump * .16 / f * (sin(f * 1.7 * s[q]! + 1.1 * s[1 - q]! + rnd(h.seed, 13 + q)) + .5 * sin(3.1 * f * s[q]! + rnd(h.seed, 15 + q))); } if (h.thread) { const u = 2 * s[1] - 1, v = 2 * s[2] - 1, b = .5 * sin(.8 * s[0] + rnd(h.seed, 11)) + .22 * sin(2.3 * s[0] + rnd(h.seed, 12));   s[1] = .5 + .5 * (u * (1 - h.thread * (1 - u * u)) * .8 + h.thread * b); s[2] = .5 + .5 * (v * (1 - h.thread * (1 - v * v)) + .3 * h.thread * b); } const sd = 1 + Math.floor(rnd(h.seed, i, 4) * nx), young = rnd(h.seed, i, 5), size = (h.size ?? 1) * (.38 + .95 * young * Math.sqrt(young) * (.6 + .4 * rnd(h.seed, i, 6))), ph = rnd(h.seed, i, 7); let path: (t: number) => Vector3; let fold = 0, roll = 0, lean = 3;
    const home = (u: number): Vector3 => { const p: Vector3 = [h.at[0] + ((s[0] - .5) * h.spread[0]) * e[0] + ((s[1] - .5) * h.spread[1]) * c[0], h.at[1] + ((s[0] - .5) * h.spread[0]) * e[1] + ((s[1] - .5) * h.spread[1]) * c[1], h.at[2] + (s[2] - .5) * h.spread[2]]; const d = drift(h.wind, p[2], u); p[0] += d[0]; p[1] += d[1]; p[2] += heave(h.wind, p[0], p[1], u); return p; };
    if (h.way === 'drift') { path = home; lean = 2 + Math.min(6, Math.abs(h.wind.shear) * 1.2); }
    else if (h.way === 'swim') {
      const v = h.speed!, g = h.gap!, y0 = (h.yaw ?? 0) * DEG_TO_TURNS, R = h.turn!; path = u => { const q = v * u - g * i + .10 * g * sin(ph + .11 * u); const b = y0; const w = R * .35 * sin(q / (6.3 * R)) + .12 * g * sin(ph + q / (2.1 * R)); const d = drift(h.wind, h.at[2], u); return [h.at[0] + q * sin(b) + w * cos(b) + d[0], h.at[1] + q * cos(b) - w * sin(b) + d[1], h.at[2] + .10 * R * sin(q / (4.4 * R) + .2) + (s[2] - .5) * h.spread[2]]; };
    } else if (h.way === 'soar') {
      const v = h.speed!, R = h.turn! * (.6 + .9 * s[0]), dir = rnd(h.seed, 8) < .5 ? 1 : -1; path = u => { const q = dir * v * u / (6.283185307179586 * R) + s[1]; const d = drift(h.wind, h.at[2], u); return [h.at[0] + R * sin(q) + d[0], h.at[1] + R * cos(q) + d[1], h.at[2] + (s[2] - .5) * h.spread[2] + .06 * R * sin(ph + .02 * u)]; }; roll = -dir * Math.min(38, Math.atan2(v * v * 1e6 / (R * 1e3), h.g ?? 9) / 0.017453292519943295);
    } else {
      const t0 = h.when! + 5 * rnd(h.seed, i, 10), T = 9; path = u => { const q = Math.max(0, Math.min(1, (u - t0) / T)), k = q * q * (3 - 2 * q) * .6 + q * q * .4, p = home(u); const over = Math.max(0, u - t0 - T); const m: Vector3 = [p[0] + (h.to![0] - h.at[0]) * k, p[1] + (h.to![1] - h.at[1]) * k, p[2] + (h.to![2] - h.at[2]) * k]; const vx = (h.to![0] - h.at[0]) * .8 / T, vy = (h.to![1] - h.at[1]) * .8 / T; return [m[0] + vx * over, m[1] + vy * over, m[2]]; }; const q = (t - t0) / T; fold = q < 0 ? .5 : Math.max(0, Math.min(1, 1.6 - 1.7 * q)); }
    const p = path(t); let [yaw, pitch] = heading(path, t); if (h.way === 'drift') { yaw = 360 * ph + 4 * t * .02 * (rnd(h.seed, i, 9) - .5); pitch = 1.5 * sin(.01 * t + ph); }
    const many = h.n > 40, r8 = (x: number) => many ? 45 * Math.round(x / 45) : x; if (many && h.way === 'drift') { yaw = r8(yaw); pitch = 0; }
    o.push({ kind: h.kind, seed: sd, x: p[0], y: p[1], z: p[2], yaw, pitch, roll, size, t: t + 97 * (many ? rnd(h.seed, sd, 21) : ph), wind: [r8(h.wind.to - yaw + 90), h.wind.shear >= 0 ? -lean : lean], fold, glow: h.glow ?? 1, id: i });
  }
  return o;
}
