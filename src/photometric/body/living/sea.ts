/**
 * A sea state for the wave passes of planet/sea.ts: which waves there are at every wind (Elfouhaily and others 1997), as random amplitudes in four
 * tiles of falling size, and how strong each tile is at another wind than the one it was made for. Metres, the wind along x.
 */
import { half } from '../../planet/data';
import type { SeaPlan } from '../../planet/sea';
import { hash4 } from '../land/noise';

const LN2 = Math.log(2), G = 9.81;
export interface SeaState { wind: number; gravity: number; /** wind speed over wave speed: 0.84 for a sea that has grown full */ age: number }
/** Curvature spectrum by wavenumber (rad/m) and how much more goes with the wind than across. */
export function waves(s: SeaState, k: number): { curve: number; along: number } {
  const g = s.gravity, U = Math.max(s.wind, 0.5), O = s.age, kp = g * O * O / (U * U), cp = U / O, KM = 370 * Math.sqrt(g / G), cm = 0.23, c = Math.sqrt(g / k * (1 + (k / KM) ** 2)), us = U * Math.sqrt(1e-3 * (0.8 + 0.065 * U));
  const x = Math.sqrt(k / kp), sigma = 0.08 * (1 + 4 / O ** 3), peak = (O < 1 ? 1.7 : 1.7 + 6 * Math.log10(O)) ** Math.exp(-((x - 1) ** 2) / (2 * sigma * sigma)), cut = Math.exp(-1.25 * (kp / k) ** 2) * peak;
  const low = 0.5 * 0.006 * Math.sqrt(O) * cp / c * cut * Math.exp(-O / Math.sqrt(10) * (x - 1)), a = us < cm ? 0.01 * (1 + Math.log(us / cm)) : 0.01 * (1 + 3 * Math.log(us / cm)), high = 0.5 * Math.max(a, 0) * cm / c * cut * Math.exp(-0.25 * (k / KM - 1) ** 2);
  return { curve: low + high, along: Math.tanh(LN2 / 4 + 4 * (c / cp) ** 2.5 + 0.13 * us / cm * (cm / c) ** 2.5) };
}
/** Of the waves between two wavenumbers: variance of the height (m2) and of the slopes, along the wind and across. */
export function spreadOf(s: SeaState, k0: number, k1: number): { height: number; up: number; side: number } {
  let height = 0, up = 0, side = 0;
  const N = 60, step = Math.log(k1 / k0) / N;
  for (let i = 0; i < N; i++) { const k = k0 * Math.exp((i + 0.5) * step), w = waves(s, k), slope = w.curve * step; height += slope / (k * k); up += slope * (0.5 + w.along / 4); side += slope * (0.5 - w.along / 4); }
  return { height, up, side };
}

export const TILE = 128, LENGTHS = [760, 143, 29, 6.1] as const, MADE_FOR = 9;
const WINDS = 141, FINEST = 3000;
/** Wavenumbers that each tile holds: from three waves across it to where the next begins, the last to its texels. */
export const span = (i: number): [number, number] => [2 * Math.PI * 3 / LENGTHS[i]!, i + 1 < LENGTHS.length ? 2 * Math.PI * 3 / LENGTHS[i + 1]! : Math.PI * TILE / LENGTHS[i]! * 0.9];

export function seaPlan(seed: number, gravity: number, tension: number, radiusM: number): SeaPlan {
  const n = TILE, B = LENGTHS.length, amp = new Float32Array(B * n * n * 2), table = new Float32Array(WINDS * (B + 1)), at = (wind: number): SeaState => ({ wind, gravity, age: 0.9 }), made = at(MADE_FOR);
  const bands = LENGTHS.map((L, i) => {
    const [k0, k1] = span(i), dk = 2 * Math.PI / L; let up = 0, side = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const kx = dk * (x < n / 2 ? x : x - n), ky = dk * (y < n / 2 ? y : y - n), k = Math.hypot(kx, ky); if (k < k0 || k >= k1) continue;
      const u = (j: number) => (hash4(x + n * y, i, j, seed + 950) + 0.5) / 2 ** 32, r = Math.sqrt(-2 * Math.log(u(0))), a = 2 * Math.PI * u(1), w = waves(made, k), cos = kx / k;
      // Waves run with the wind: next to none come against it.
      const way = (1 + w.along * (2 * cos * cos - 1)) / Math.PI * (cos > 0 ? 0.96 : 0.04), sd = Math.sqrt(w.curve * way / k ** 4) * dk, g1 = r * Math.cos(a), g2 = r * Math.sin(a), o = ((i * n + y) * n + x) * 2, e = sd * sd * (g1 * g1 + g2 * g2) / 2;
      amp[o] = sd * g1; amp[o + 1] = sd * g2; up += kx * kx * e; side += ky * ky * e;
    }
    const own = spreadOf(made, k0, k1);
    for (let j = 0; j < WINDS; j++) { const v = spreadOf(at(Math.max(j / 2, 0.5)), k0, k1); table[i * WINDS + j] = Math.sqrt((v.up + v.side) / (own.up + own.side)); }
    return { L, k0, S: 0.77 * L, quick: [0, 0.2, 0.6, 1][i]!, up, side, swell: -99, seed: seed * 7 + i };
  });
  for (let j = 0; j < WINDS; j++) { const v = spreadOf(at(Math.max(j / 2, 0.5)), span(B - 1)[1], FINEST); table[B * WINDS + j] = v.up + v.side; }
  const Hs = 4 * Math.sqrt(spreadOf(made, ...[span(0)[0], span(B - 1)[1]] as [number, number]).height);
  return { n, bands, foamBands: 3, amp, table, Hs, depth: 1e9, along: 0.6, choppy: 1, g: gravity, tension, index: 1.34, water: [0, 0, 0], soak: [0, 0, 0], bubble: [0, 0, 0],
    foam: { on: false, sg: 0, streak: 0, dir: 0, n: 8, levels: [] }, wind: { n: 2, levels: [[0, 0, 1e7]], data: new Uint16Array(32) }, R: radiusM };
}
/** The wind of a place for the passes: its strength, and its way on the plane they work in. */
export function windPage(strong: number, x: number, y: number): Uint16Array<ArrayBuffer> {
  const o = new Uint16Array(32), l = Math.hypot(x, y) || 1;
  for (let i = 0; i < 4; i++) { o.set([half(strong), half(1.15 * strong), 0, 0], 4 * i); o.set([half(x / l), half(y / l), 0, 0], 16 + 4 * i); }
  return o;
}
