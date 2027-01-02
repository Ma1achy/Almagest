import * as det from '../../../../../../../core/math/det';
import { smoothstep01 as smooth } from '../../../../../../../core/math/smooth';
import { boltzmannErgK, lightSpeedCmS, solarMassG } from '../../../../../../../core/physics/constants';
import * as octa from '../octa';
import type { HydrogenPerCm3, Parsecs, KmPerSecond, PressureKPerCm3 } from '../../../../laws/types';
// source: gaps/ism-objects/1-hii.md §3, common warm-gas pressure across sectors. [R] read, [D] derived, [A] assumed.
import { ALPHA_B, PC_CM } from '../../../gas/light/ionisation';

export const MYR_S = 3.15576e13;
const KB = boltzmannErgK;
// source: Isothermal sound speed of 10⁴ K ionised gas, cm/s [D].
export const C_II = 11.4e5;
export const MSUN_PC3_PER_H = 1.4 * 1.67356e-24 * det.whole(PC_CM, 3) / solarMassG;

// source: ESTIMATE, cluster assembly time (Myr)
export const T_ASSEMBLE = 0.3;
// source: Corbelli+2017 (M33, Myr)
export const CLOUD_LIFE = 14;
// source: Corbelli+2017 (M33)
export const freeMyr = (ageMyr: number) => { const t = Math.min(1, Math.max(0, (ageMyr - 3) / (CLOUD_LIFE - 3))); return ageMyr * t * t * (3 - 2 * t); };
// source: Scoville+2001 (3 Myr flat, 1 Myr e-fold)
const T_FLAT = 3, T_FADE = 1;
/** Photons/s per Msun/yr of steady star formation (Kennicutt & Evans 2012), as ABSORBED_PER_SFR uses. */
export const Q_PER_SFR = 1.36e53;
export const Q_PER_MSUN = Q_PER_SFR / ((T_FLAT + T_FADE - T_ASSEMBLE / 2) * 1e6);

export function clusterQ(massMsun: number, ageMyr: number) {
  if (ageMyr <= 0) return 0;
  return massMsun * Q_PER_MSUN * smooth(0, T_ASSEMBLE, ageMyr) * det.exp(-Math.max(0, ageMyr - T_FLAT) / T_FADE);
}

/**
 * Share of a dusty region's ionising photons that ionises hydrogen; dust takes
 * the rest (Draine 2011 eq. for f_ion, beta 3, gamma 10 [R]). nRms: rms
 * density, cm^-3. dustToGas scales the cross-section (1 = solar).
 */
export function ionisedShare(q: number, nRms: number, dustToGas = 1) {
  const beta = 3, gamma = 10;
  const tau = 2.1 * dustToGas * det.cbrt(q / 1e49 * nRms / 1e3);
  const A = 1 / (1 + 0.75 * det.pow(gamma, 0.65) * det.pow(beta, -0.44)), B = 0.5 / (1 + 0.1 * det.pow((gamma / beta), 1.5));
  return 1 / (1 + (2 / 3 + A * B) * tau) + A * B * tau / (1 + B * tau);
}

export const ionisedDensity = (q: number, rPc: number) => Math.sqrt(3 * q / (4 * Math.PI * ALPHA_B * det.whole((rPc * PC_CM), 3)));

// source: Spitzer expansion law for an ionisation front in uniform gas.
export function spitzer(q: number, n: number, ageMyr: number) {
  const rs = det.cbrt(3 * 0.7 * q / (4 * Math.PI * ALPHA_B * n * n)) / PC_CM;
  return rs * det.pow((1 + 7 * C_II * Math.max(0, ageMyr) * MYR_S / PC_CM / (4 * rs)), (4 / 7));
}

// source: ESTIMATE, recalled Rosette/Orion wind force (dyn s)
export const WIND_FORCE_PER_Q = 5.7e-22;
/**
 * Push of the stars' light over their ionising rate, dyn s [D]: every photon is taken once by dust or gas at the front
 * (Krumholz & Matzner 2009, eq. 1 with f_trap 1 [R]), L / c Q = (1 + beta) <h nu> / c with the beta 3 and 18 eV that
 * ionisedShare uses. Infrared light trapped in the wall is left out.
 */
export const LIGHT_FORCE_PER_Q = 4 * 18 * 1.602e-12 / lightSpeedCmS;
// source: ESTIMATE, hot gas leak time (Myr)
export const T_WIND_LEAK = 0.5;
// source: Energy-driven wind bubble 28 (Q49/n)^0.2 t^0.6, then wind thrust against warm gas pressure 2 n k T.
export function windRadius(q: number, nAround: number, nII: number, ageMyr: number, force = WIND_FORCE_PER_Q * q, kept = det.exp(-(det.whole((ageMyr / T_WIND_LEAK), 2)))) {
  if (!(q > 0) || ageMyr <= 0) return 0;
  const energy = 28 * det.pow((q / 1e49 / nAround), 0.2) * det.pow(ageMyr, 0.6);
  const push = Math.sqrt(force / (8 * Math.PI * nII * KB * 1e4)) / PC_CM;
  if (energy <= push) return energy;
  return push + (energy - push) * kept;
}

export function octEncode(d: readonly number[]): [number, number] {
  return octa.octEncode(d);
}

export function octWrap(i: number, j: number, n: number): [number, number] {
  return octa.octWrap(i, j, n);
}

export function shellVolume(K: number, w: number) {
  if (Math.abs(K) < 0.3) {
    const P = (x: number) => {
      const x3 = det.whole(x, 3), x4 = x3 * x, x5 = x4 * x, x6 = x5 * x, x7 = x6 * x;
      return x3 / 3 - K * (x3 / 3 - x4 / 4) + K * K / 2 * (x3 / 3 - x4 / 2 + x5 / 5)
        - det.whole(K, 3) / 6 * (x3 / 3 - 3 * x4 / 4 + 3 * x5 / 5 - x6 / 6)
        + det.whole(K, 4) / 24 * (x3 / 3 - x4 + 6 * x5 / 5 - 2 * x6 / 3 + x7 / 7);
    };
    return P(1) - P(w);
  }
  const F = (x: number) => det.exp(-K * (1 - x)) * (x * x / K - 2 * x / (K * K) + 2 / det.whole(K, 3));
  return F(1) - F(w);
}
export const shellDepth = (K: number, w: number) => Math.abs(K) < 1e-4 ? 1 - w : -det.expm1(-K * (1 - w)) / K;

export function outflow(x: number) {
  const l = 1 + Math.max(0, x), b = 1 + 4 * det.log(l);
  let m2 = b + 1.4 * Math.sqrt(b - 1);
  for (let i = 0; i < 4; i++) m2 = b + det.log(m2);
  return 1 / (Math.sqrt(m2) * l * l);
}

export interface FrontSource {
  q: number;
  ageMyr: number;
  rMax: Parsecs;
  dustToGas?: number;
  force?: number;
  spread?: Parsecs;
  past?: FrontPast;
}
export interface FrontPast {
  light?: readonly number[];
  outside?: { eddy: KmPerSecond; pressure: PressureKPerCm3 };
  vent?: boolean;
  blasts?: readonly (readonly [timeMyr: number, count: number])[];
  coast?: boolean;
}
export const PAST_LIGHT = 16, PAST_BLASTS = 8;
export function lightAt(light: readonly number[], t: number, age: number) {
  const x = Math.sqrt(Math.min(1, Math.max(0, t / age))) * (light.length - 1), i = Math.min(light.length - 2, Math.floor(x));
  return light[i]! + (light[i + 1]! - light[i]!) * (x - i);
}
/** Momentum one supernova gives the gas round it, Msun km/s (3e5 at 1 per cm^3, falling as n^-0.17: Kim & Ostriker 2015 [recalled]; at 100 per cm^3). */
export const BLAST_PUSH = 3e5 * det.pow(100, -0.17);
// source: Warm gas pressure ρ cII²/k for one H per cm³.
const WARM_K = 1.4 * 1.67356e-24 * (C_II * C_II) / KB;
// source: Momentum of one blast per steradian divided by cII.
const BLAST_UNIT = BLAST_PUSH / (4 * Math.PI * MSUN_PC3_PER_H * C_II / 1e5);
// source: Isotropic turbulent pressure ρ σ²/3.
export const holdBack = (o: { eddy: KmPerSecond; pressure: PressureKPerCm3 }): [number, number] => [det.whole((o.eddy * 1e5 / C_II), 2) / 3, o.pressure / WARM_K];
// source: ESTIMATE, 5e6 K wind sound speed (pc/Myr)
const HOT_SPEED = 300 * 1.0227;
export type GasDensity = (dir: readonly [number, number, number], radiusPc: number, widthPc: number) => HydrogenPerCm3;

export interface FrontMap {
  n: number;
  R: Float32Array; K: Float32Array; w: Float32Array;
  absorbed: Float32Array;
  swept: Float32Array; wall: Float32Array;
  closed: Float32Array;
  solid: Float32Array;
  /** Hydrogen-ionising photons/s emitted by the source: f Q. */
  qH: number; ionised: number; meanR: number; nII: number;
}

// source: ESTIMATE, finite fast front speed (cm/s)
const V_FLASH = 3e8;
// source: ESTIMATE, wall support sigma 2.5 km/s
const WALL_SIGMA = 2.5e5;
const OPEN_K = -4;
// source: ESTIMATE, shadow smoothing angle (rad)
const FILL = 0.05, FILL_TEXELS = 0.9, REACH = 2.6;
// source: Henney+2005 (0.12 of curvature radius)
const CONVEX = 0.12;

// source: ESTIMATE, Canto+1998; Raga (~3 widths)
const DIFFUSE = 1 / 3;
export const lightCone = (R: number, spread: number, r: number) => r < R ? (R - r) * Math.min(1, DIFFUSE + 2 * spread / R) : 0;

export function buildFrontMap(src: FrontSource, density: GasDensity, n = 64, steps = 64, rMin = 0.02): FrontMap {
  const N = n * n, lnStep = det.log(src.rMax / rMin) / steps;
  const out: FrontMap = { n, R: new Float32Array(N), K: new Float32Array(N), w: new Float32Array(N), absorbed: new Float32Array(N),
    swept: new Float32Array(N), wall: new Float32Array(N), closed: new Float32Array(N), solid: new Float32Array(N),
    qH: 0, ionised: 1, meanR: 0, nII: 0 };
  const r = Float64Array.from({ length: steps }, (_, i) => rMin * det.exp((i + 0.5) * lnStep));
  const edge = Float64Array.from({ length: steps + 1 }, (_, i) => rMin * det.exp(i * lnStep));
  const gas = new Float32Array(N * steps), dirs: [number, number, number][] = [];
  let total = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const t = i + n * j, x = 2 * (i + 0.5) / n - 1, y = 2 * (j + 0.5) / n - 1;
    const d = octa.octDecode((i + 0.5) / n, (j + 0.5) / n), z = 1 - Math.abs(x) - Math.abs(y);
    const q = z < 0 ? [1 - Math.abs(y), 1 - Math.abs(x), z] : [x, y, z];
    dirs.push(d);
    total += out.solid[t] = det.whole(det.hypot(q[0]!, q[1]!, q[2]!), -3);
  }
  for (let t = 0; t < N; t++) out.solid[t]! /= total;
  const lit = (meanR: number) => {
    for (let t = 0; t < N; t++) {
      const width = 2 * Math.sqrt(4 * Math.PI * out.solid[t]!);
      for (let s = 0; s < steps; s++) gas[t * steps + s] = density(dirs[t]!, r[s]!, Math.max(width * r[s]!, lightCone(meanR, src.spread ?? 0, r[s]!)));
    }
  };
  lit(0);
  const age = src.ageMyr * MYR_S, unit = det.whole(PC_CM, 3) * 4 * Math.PI * ALPHA_B;
  const kind = new Uint8Array(N);
  const force = (src.force ?? (LIGHT_FORCE_PER_Q + WIND_FORCE_PER_Q) * src.q) / (4 * Math.PI * (PC_CM * PC_CM) * 1.4 * 1.67356e-24 * (C_II * C_II));
  const past = src.past, light = past?.light, blasts = past?.blasts ?? [], [hold, still] = past?.outside ? holdBack(past.outside) : [0, 0];
  let vented = 0;
  let f = 0.6, meanR = 0;
  for (let pass = 0; pass < 8; pass++) {
    if (pass === 4) lit(meanR);
    const qH = f * src.q, c = Math.sqrt(3 * qH / (4 * Math.PI * ALPHA_B * det.whole(PC_CM, 3)));
    const meanR0 = meanR > 0 ? meanR : src.rMax, nMean = meanR > 0 ? c * det.pow(meanR, -1.5) : Infinity;
    let ln = 0, ws = 0; vented = 0;
    for (let t = 0; t < N; t++) {
      let mass = 0, push = 0, blast = 0;
      let time = 0, used = 0, thin = 0, R = src.rMax, hit = 0, m1 = 0;
      for (let s = 0; s < steps; s++) {
        const rs = r[s]!, dr = edge[s + 1]! - edge[s]!, g = gas[t * steps + s]!, nII = c * det.pow(rs, -1.5);
        const e = Math.min(Math.max(Math.min(g, nMean), nMean * outflow(rs / meanR0)), nII), du = unit * e * e * (det.whole(edge[s + 1]!, 3) - det.whole(edge[s]!, 3)) / 3 / qH;
        if (past) {
          const h = light ? Math.max(1e-4, lightAt(light, time / MYR_S, src.ageMyr)) : 1,
            then = nII * Math.sqrt(h),
            e1 = Math.min(Math.max(Math.min(g, nMean * Math.sqrt(h)), nMean * Math.sqrt(h) * outflow(rs / meanR0)), then);
          const du1 = unit * e1 * e1 * (det.whole(edge[s + 1]!, 3) - det.whole(edge[s]!, 3)) / 3 / (qH * h), flash = g > then ? 0 : Math.min(1, Math.max(0, (1 - thin) / du1));
          const drive = then + force * h / (rs * rs), net = drive - Math.max(still, hold * rs * g);
          let v = Math.min(1, Math.sqrt(Math.max(net, 1e-4 * drive) / Math.max(g, 1e-6)));
          const after = mass * (1 - flash) + Math.max(g - then, 0) * rs * rs * dr;
          if (past.coast) {
            const was = push * (1 - flash);
            push = Math.sqrt(Math.max(was * was + 2 * after * rs * rs * net * dr, 0));
            if (push > after) push = Math.max(after, Math.min(was, push));
            for (; blast < blasts.length && blasts[blast]![0] <= time / MYR_S; blast++) push += blasts[blast]![1] * BLAST_UNIT;
            v = after > 0 ? Math.min(5, Math.max(push / after, 0.01)) : 1;
          }
          mass = after;
          const dt = (flash / V_FLASH + (1 - flash) / (v * C_II)) * dr * PC_CM, x = Math.min(1, (age - time) / dt);
          if (g <= then) thin += du1 * x;
          used += du * x; m1 += du * x * rs; time += dt;
          if (x < 1) { R = edge[s]! + x * dr; hit = g > nII ? 1 : 2; break; }
          continue;
        }
        // The shell's momentum: rho v^2 = warm gas pressure + light and wind (Krumholz & Matzner 2009, thin shell).
        const flash = g > nII ? 0 : Math.min(1, Math.max(0, (1 - thin) / du));
        const dt = (flash / V_FLASH + (1 - flash) * Math.max(1, Math.sqrt(g / (nII + force / (rs * rs)))) / C_II) * dr * PC_CM;
        const x = Math.min(1, (age - time) / dt);
        if (g <= nII) thin += du * x;
        used += du * x; m1 += du * x * rs; time += dt;
        if (x < 1) { R = edge[s]! + x * dr; hit = g > nII ? 1 : 2; break; }
      }
      if (!hit) vented += out.solid[t]! * (age - time) / MYR_S;
      out.R[t] = R; kind[t] = hit; out.closed[t] = hit === 1 ? 1 : 0;
      out.absorbed[t] = hit === 1 || thin >= 1 ? 1 : Math.min(1, used);
      out.K[t] = used > 0 ? m1 / used / R : 0.75;
      if (hit === 1) { ln += out.solid[t]! * det.log(R); ws += out.solid[t]!; }
    }
    if (!(ws > 0)) for (let t = 0; t < N; t++) { ln += out.solid[t]! * det.log(out.R[t]!); ws += out.solid[t]!; }
    meanR = det.exp(ln / ws);
    out.nII = ionisedDensity(qH, meanR);
    out.qH = qH; out.ionised = f;
    f = ionisedShare(src.q, out.nII, src.dustToGas);
  }
  out.meanR = meanR;
  const V0 = shellVolume(OPEN_K, 0), x0 = (1 - 3 * V0) / OPEN_K / V0;
  for (let t = 0; t < N; t++) if (!kind[t]) out.R[t] = out.K[t]! * out.R[t]! / x0;
  const cap = Math.min(REACH * meanR, 0.85 * src.rMax), col = new Float32Array(N);
  for (let t = 0; t < N; t++) {
    const R = out.R[t]! / det.pow((1 + det.whole((out.R[t]! / cap), 4)), 0.25);
    for (let s = 0; s < steps && edge[s]! < R; s++) col[t]! += gas[t * steps + s]! * (det.whole(Math.min(R, edge[s + 1]!), 3) - det.whole(edge[s]!, 3)) / 3;
    const f = Math.min(1, Math.max(0, (out.R[t]! / cap - 0.4) / 0.6)), far = f * f * (3 - 2 * f);
    out.R[t] = det.log(R);
    out.K[t] = kind[t] ? out.K[t]! + (x0 - out.K[t]!) * far : x0;
    out.closed[t]! *= 1 - far;
  }
  const fill = Math.max(FILL_TEXELS, FILL * n / 3.5449077), wide = Math.min(8, Math.ceil(2 * fill));
  for (const a of [out.R, out.K, out.absorbed, out.closed, col]) {
    const was = a.slice();
    for (let t = 0; t < N; t++) {
      let sum = 0, w = 0;
      for (let b = -wide; b <= wide; b++) for (let c = -wide; c <= wide; c++) {
        const [i, j] = octWrap(t % n + b, Math.floor(t / n) + c, n), g = det.exp(-0.5 * (b * b + c * c) / (fill * fill));
        sum += g * was[i + n * j]!; w += g;
      }
      a[t] = sum / w;
    }
  }
  for (let t = 0; t < N; t++) { out.R[t] = det.exp(out.R[t]!); }
  const at = (i: number, j: number) => { const [a, b] = octWrap(i, j, n); return det.log(out.R[a + n * b]!); };
  const kept = past?.vent ? det.exp(-3 * HOT_SPEED / meanR * vented) : undefined;
  const nAround = Math.max(1e-3, meanDensity(gas, r, edge, steps, out, meanR));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const t = i + n * j, R = out.R[t]!;
    const h2 = 4 * Math.PI * out.solid[t]!;
    const lap = (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1) - 4 * at(i, j)) / h2;
    const convex = Math.max(0, Math.min(lap / 2 - 1, 0.5 / Math.sqrt(h2)));
    const thin = solveMean(out.K[t]!), x = thin + out.closed[t]! * (1 + convex / CONVEX - thin);
    const local = out.nII * det.pow((R / meanR), -1.5);
    out.w[t] = Math.min(0.8, windRadius(src.q, nAround, local, src.ageMyr, undefined, kept) / R);
    out.K[t] = x;
    const inside = Math.min(col[t]!, local * det.whole(R, 3) / 3 * (1 - det.whole(out.w[t]!, 3)));
    out.swept[t] = (col[t]! - inside) / (R * R) * PC_CM;
    const nWall = local * det.whole((C_II / WALL_SIGMA), 2);
    out.wall[t] = Math.min(0.3 * R, Math.max(out.swept[t]! / nWall / PC_CM, 1e-3 * R));
  }
  return out;
}

function meanDensity(gas: Float32Array, r: Float64Array, edge: Float64Array, steps: number, m: FrontMap, R: number) {
  let sum = 0, vol = 0;
  for (let s = 0; s < steps && r[s]! < R; s++) {
    const v = det.whole(edge[s + 1]!, 3) - det.whole(edge[s]!, 3);
    let a = 0;
    for (let t = 0; t < m.n * m.n; t++) a += m.solid[t]! * gas[t * steps + s]!;
    sum += a * v; vol += v;
  }
  return vol > 0 ? sum / vol : 1;
}

export function solveMean(m: number) {
  let lo = -30, hi = 30;
  for (let i = 0; i < 40; i++) {
    const K = (lo + hi) / 2;
    const V = shellVolume(K, 0), first = Math.abs(K) < 0.05 ? 0.25 - K * 0.05 : (1 - 3 * V) / K;
    if (first / V < m) lo = K; else hi = K;
  }
  return (lo + hi) / 2;
}
