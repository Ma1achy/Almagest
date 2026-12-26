/**
 * Ionisation front of a young cluster by direction (the "front map"): how far
 * its ionising light has pushed through the gas that is already there.
 *
 * Every direction is a sector with the region's common warm-gas pressure
 * (gaps/ism-objects/1-hii.md section 3). Walls, pillars and open sides all
 * come from one running sum outward through the scene's own density:
 *   t(R)  = int max(0, sqrt(n / nII)) dr / ci        time to push the front to R
 *   nII(r) = sqrt(3 fQ / (4 pi alphaB r^3))           ionised density at radius r
 *   f(R)  = 4 pi alphaB int min(n, nII(Rbar))^2 r^2 dr / fQ   photons used up
 * Thin gas is crossed at once until f reaches 1, and pushed at c_II from there.
 * The front stands where t reaches the age. Where that never happens the direction is open: warm gas streams out
 * of the cavity there (`outflow`), glows less and less, has no far wall, and
 * the photons it does not use leak into the diffuse layer.
 *
 * Units: pc, Myr, cm^-3, photons/s, dyn. Tags: [R] read in the source by the
 * research notes, [D] derived, [A] assumed.
 */
import { ALPHA_B, PC_CM } from '../gas/ionisation';

export const MYR_S = 3.15576e13;
const KB = 1.380649e-16;
/** Isothermal sound speed of 10^4 K ionised gas, cm/s [D]. */
export const C_II = 11.4e5;
/** H per cm^3 to Msun per pc^3, with helium (1.4 m_H) [D]. */
export const MSUN_PC3_PER_H = 1.4 * 1.67356e-24 * PC_CM ** 3 / 1.98847e33;

/** Time a cluster takes to assemble and light up, Myr [A]. Its light rises over this, never pops. */
export const T_ASSEMBLE = 0.3;
/** Lifetime of a molecular cloud, Myr (Corbelli+2017, M33 [R]). */
export const CLOUD_LIFE = 14;
/** Myr that stars of this age have moved freely: held with their gas at first, on their own as the cloud goes (Corbelli+2017, M33). */
export const freeMyr = (ageMyr: number) => { const t = Math.min(1, Math.max(0, (ageMyr - 3) / (CLOUD_LIFE - 3))); return ageMyr * t * t * (3 - 2 * t); };
/** Ionising light: flat for 3 Myr, then an e-fold of 1 Myr (Scoville+2001) [R]. */
const T_FLAT = 3, T_FADE = 1;
/** Photons/s per Msun/yr of steady star formation (Kennicutt & Evans 2012), as ABSORBED_PER_SFR uses. */
export const Q_PER_SFR = 1.36e53;
/** Photons/s per Msun of new cluster: the steady rate over the time integral of the law above [D]. */
export const Q_PER_MSUN = Q_PER_SFR / ((T_FLAT + T_FADE - T_ASSEMBLE / 2) * 1e6);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function clusterQ(massMsun: number, ageMyr: number) {
  if (ageMyr <= 0) return 0;
  return massMsun * Q_PER_MSUN * smooth(0, T_ASSEMBLE, ageMyr) * Math.exp(-Math.max(0, ageMyr - T_FLAT) / T_FADE);
}

/**
 * Share of a dusty region's ionising photons that ionises hydrogen; dust takes
 * the rest (Draine 2011 eq. for f_ion, beta 3, gamma 10 [R]). nRms: rms
 * density, cm^-3. dustToGas scales the cross-section (1 = solar).
 */
export function ionisedShare(q: number, nRms: number, dustToGas = 1) {
  const beta = 3, gamma = 10;
  const tau = 2.1 * dustToGas * Math.cbrt(q / 1e49 * nRms / 1e3);
  const A = 1 / (1 + 0.75 * gamma ** 0.65 * beta ** -0.44), B = 0.5 / (1 + 0.1 * (gamma / beta) ** 1.5);
  return 1 / (1 + (2 / 3 + A * B) * tau) + A * B * tau / (1 + B * tau);
}

/** Density of ionised gas that uses `q` photons inside radius r (pc). */
export const ionisedDensity = (q: number, rPc: number) => Math.sqrt(3 * q / (4 * Math.PI * ALPHA_B * (rPc * PC_CM) ** 3));

/** Radius (pc) of a front in even gas of density n after ageMyr (Spitzer's expansion law). */
export function spitzer(q: number, n: number, ageMyr: number) {
  const rs = Math.cbrt(3 * 0.7 * q / (4 * Math.PI * ALPHA_B * n * n)) / PC_CM;
  return rs * (1 + 7 * C_II * Math.max(0, ageMyr) * MYR_S / PC_CM / (4 * rs)) ** (4 / 7);
}

/**
 * Wind force over ionising rate, dyn s: 6e28 / 1.2e50 (Rosette) and 6e27 / 9.2e48
 * (Orion) from the notes' inputs, which are recalled, not read [A].
 */
export const WIND_FORCE_PER_Q = 5.7e-22;
/**
 * Push of the stars' light over their ionising rate, dyn s [D]: every photon is taken once by dust or gas at the front
 * (Krumholz & Matzner 2009, eq. 1 with f_trap 1 [R]), L / c Q = (1 + beta) <h nu> / c with the beta 3 and 18 eV that
 * ionisedShare uses. Infrared light trapped in the wall is left out.
 */
export const LIGHT_FORCE_PER_Q = 4 * 18 * 1.602e-12 / 2.998e10;
/** Hot gas is bottled up at first and leaks once the region opens, over about this time, Myr [A]. */
export const T_WIND_LEAK = 0.5;
/**
 * Radius (pc) of the hollow the stellar wind keeps clear. Young and closed: the
 * energy-driven bubble 28 (Q49 / n)^0.2 t^0.6. Once hot gas leaks: the wind's
 * push against the warm gas pressure 2 n k T. nAround: gas the bubble grew
 * into; nII: ionised density now. Continuous in age.
 */
export function windRadius(q: number, nAround: number, nII: number, ageMyr: number, force = WIND_FORCE_PER_Q * q, kept = Math.exp(-((ageMyr / T_WIND_LEAK) ** 2))) {
  if (!(q > 0) || ageMyr <= 0) return 0;
  const energy = 28 * (q / 1e49 / nAround) ** 0.2 * ageMyr ** 0.6;
  const push = Math.sqrt(force / (8 * Math.PI * nII * KB * 1e4)) / PC_CM;
  if (energy <= push) return energy;
  return push + (energy - push) * kept;
}

// ------------------------------------------------------------ directions

/** Octahedral map: unit direction to [0, 1)^2 and back. */
export function octEncode(d: readonly number[]): [number, number] {
  const s = Math.abs(d[0]!) + Math.abs(d[1]!) + Math.abs(d[2]!) || 1e-30;
  let x = d[0]! / s, y = d[1]! / s;
  if (d[2]! < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), b = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; y = b; }
  return [(x + 1) / 2, (y + 1) / 2];
}
export function octDecode(u: number, v: number): [number, number, number] {
  let x = 2 * u - 1, y = 2 * v - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1), b = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; y = b; }
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
}
/** Texel across an edge of the octahedral square: the same edge, mirrored. */
export function octWrap(i: number, j: number, n: number): [number, number] {
  if (i < 0) { i = -1 - i; j = n - 1 - j; } else if (i >= n) { i = 2 * n - 1 - i; j = n - 1 - j; }
  if (j < 0) { j = -1 - j; i = n - 1 - i; } else if (j >= n) { j = 2 * n - 1 - j; i = n - 1 - i; }
  return [i, j];
}

// ------------------------------------------------------------ radial light profile
//
// Along a direction the glow per volume is J e^(-k d) for Rw < r < R, with
// d = R - r. k > 0: gas streaming off a wall, bright at the front. k < 0: an
// open side, fading outward. k is stored as K = k R.

/** int_w^1 e^(-K (1 - x)) x^2 dx. */
export function shellVolume(K: number, w: number) {
  if (Math.abs(K) < 0.3) {
    // Series in K: moments of x^2 (1 - x)^m.
    const P = (x: number) => {
      const x3 = x ** 3, x4 = x3 * x, x5 = x4 * x, x6 = x5 * x, x7 = x6 * x;
      return x3 / 3 - K * (x3 / 3 - x4 / 4) + K * K / 2 * (x3 / 3 - x4 / 2 + x5 / 5)
        - K ** 3 / 6 * (x3 / 3 - 3 * x4 / 4 + 3 * x5 / 5 - x6 / 6)
        + K ** 4 / 24 * (x3 / 3 - x4 + 6 * x5 / 5 - 2 * x6 / 3 + x7 / 7);
    };
    return P(1) - P(w);
  }
  const F = (x: number) => Math.exp(-K * (1 - x)) * (x * x / K - 2 * x / (K * K) + 2 / K ** 3);
  return F(1) - F(w);
}
/** int_w^1 e^(-K (1 - x)) dx. */
export const shellDepth = (K: number, w: number) => Math.abs(K) < 1e-4 ? 1 - w : -Math.expm1(-K * (1 - w)) / K;

/**
 * Density of gas streaming out of an open side at r = x mean radii from the
 * star, over the density in the closed cavity [D]. The flow leaves the far
 * wall, one mean radius behind the star, at the sound speed and spreads, so
 * n ~ 1 / (M l^2) with l = 1 + x and the isothermal wind M^2 - ln M^2 = 1 + 4 ln l.
 */
export function outflow(x: number) {
  const l = 1 + Math.max(0, x), b = 1 + 4 * Math.log(l);
  let m2 = b + 1.4 * Math.sqrt(b - 1);
  for (let i = 0; i < 4; i++) m2 = b + Math.log(m2);
  return 1 / (Math.sqrt(m2) * l * l);
}

// ------------------------------------------------------------ the map

export interface FrontSource {
  /** Ionising photons/s emitted (before dust). */
  q: number;
  ageMyr: number;
  /** Outer limit of the walk, pc. */
  rMax: number;
  dustToGas?: number;
  /** Push of light and wind on the front beside the warm gas pressure, dyn. Default: both, not trapped. */
  force?: number;
  /** Rms distance of the ionising stars from the centre, pc an axis. */
  spread?: number;
  /** What the region has been through. Without it the front is the one today's light would have made. */
  past?: FrontPast;
  /** The solver of the 23 December pictures: light goes down one line from the centre, only warm gas pushes, and directions share fronts over a texel. */
  plain?: boolean;
}
/** Each part acts alone; one left out changes nothing. */
export interface FrontPast {
  /** Ionising light over today's, at age (i / (n - 1))^2 (lightAt). */
  light?: readonly number[];
  /** Eddy speed of the gas at 1 pc (km/s, all three components; stir.ts), whose pressure holds the front back, and pressure outside, P/k. */
  outside?: { eddy: number; pressure: number };
  /** Hot wind gas leaves through the sides that have opened, instead of on a fixed clock. */
  vent?: boolean;
  /** Supernovae: time since the first stars (Myr) and how many. Their push needs `coast`. */
  blasts?: readonly (readonly [number, number])[];
  /** The shell keeps its momentum. */
  coast?: boolean;
}
export const PAST_LIGHT = 16, PAST_BLASTS = 8;
/** Light over today's at time t (Myr) of a region this old. */
export function lightAt(light: readonly number[], t: number, age: number) {
  const x = Math.sqrt(Math.min(1, Math.max(0, t / age))) * (light.length - 1), i = Math.min(light.length - 2, Math.floor(x));
  return light[i]! + (light[i + 1]! - light[i]!) * (x - i);
}
/** Momentum one supernova gives the gas round it, Msun km/s (3e5 at 1 per cm^3, falling as n^-0.17: Kim & Ostriker 2015 [recalled]; at 100 per cm^3). */
export const BLAST_PUSH = 3e5 * 100 ** -0.17;
/** Warm gas of one H per cm^3: its pressure over k, K cm^-3 (rho cII^2). */
const WARM_K = 1.4 * 1.67356e-24 * C_II ** 2 / KB;
/** ... one blast a steradian, in shell mass (H per cm^3 pc^3) times cII. */
const BLAST_UNIT = BLAST_PUSH / (4 * Math.PI * MSUN_PC3_PER_H * C_II / 1e5);
/** Pressures that hold a front back, over that of warm gas of one H per cm^3: of the eddies a pc of radius and an H per cm^3 (rho s^2 / 3), and outside. */
export const holdBack = (o: { eddy: number; pressure: number }): [number, number] => [(o.eddy * 1e5 / C_II) ** 2 / 3, o.pressure / WARM_K];
/** Sound speed of the hot gas, pc / Myr: 5e6 K [A; winds 1e6 to 1e7 K]. */
const HOT_SPEED = 300 * 1.0227;
/** Hydrogen density (cm^-3) at r pc along a unit direction, averaged over a patch `width` pc across. */
export type GasDensity = (dir: readonly [number, number, number], r: number, width: number) => number;

export interface FrontMap {
  n: number;
  /** Per texel, row-major. R: front, pc. K: R / thickness of the glow (signed). w: wind radius / R. */
  R: Float32Array; K: Float32Array; w: Float32Array;
  /** Share of the ionising photons used up in this direction. */
  absorbed: Float32Array;
  /** Swept-up neutral gas outside the front, H per cm^2; and its thickness, pc. */
  swept: Float32Array; wall: Float32Array;
  /** 1 where a wall stopped the front; 0 in thin gas and open directions, which must never show a wall. */
  closed: Float32Array;
  /** Solid angle of each texel / 4 pi (sums to 1). */
  solid: Float32Array;
  /** Hydrogen-ionising photons/s emitted by the source: f Q. */
  qH: number; ionised: number; meanR: number; nII: number;
}

/**
 * Speed of the fast early front through gas too thin to resist, cm/s: finite so
 * the front never jumps a gap as the age moves on [A; it only has to be far
 * above C_II].
 */
const V_FLASH = 3e8;
/**
 * Neutral wall: density = ionised density x (cII / sigma)^2, pressure balance
 * against the wall's turbulent and magnetic support, sigma 2.5 km/s [A].
 */
const WALL_SIGMA = 2.5e5;
/** Outward fade of an open side, e-folds from the star to the end of the map: 0.02 of the light per volume is left there. */
const OPEN_K = -4;
/**
 * Angle (rad) over which neighbouring directions share a front, never under FILL_TEXELS of the map, and the longest front
 * over the mean one [A]. Shadows narrower than this are lit from the sides; left alone they stand as straight rays.
 */
const FILL = 0.05, FILL_TEXELS = 0.9, REACH = 2.6;
/** Thickness of gas boiling off a convex wall: 0.12 of the radius of curvature (Henney+2005 [R]). */
const CONVEX = 0.12;

/** Width over length of a shadow that light re-emitted by the gas around has filled: about three widths [A; Canto+1998, Raga]. */
const DIFFUSE = 1 / 3;
/**
 * Width (pc) of the gas at r that decides how much light reaches the front at R: a point there is lit by stars spread
 * over the cluster (rms `spread` an axis) and by the diffuse field from all sides of the ray, not down one line from one
 * centre. The cone is wide near the stars and closes at the front, so a small clump far inside casts no ray, while a
 * wall, or a clump just before the front, does stop it.
 */
export const lightCone = (R: number, spread: number, r: number) => r < R ? (R - r) * Math.min(1, DIFFUSE + 2 * spread / R) : 0;

export function buildFrontMap(src: FrontSource, density: GasDensity, n = 64, steps = 64, rMin = 0.02): FrontMap {
  const N = n * n, lnStep = Math.log(src.rMax / rMin) / steps;
  const out: FrontMap = { n, R: new Float32Array(N), K: new Float32Array(N), w: new Float32Array(N), absorbed: new Float32Array(N),
    swept: new Float32Array(N), wall: new Float32Array(N), closed: new Float32Array(N), solid: new Float32Array(N),
    qH: 0, ionised: 1, meanR: 0, nII: 0 };
  // Log-spaced shells: the same relative resolution near the star and at the edge.
  const r = Float64Array.from({ length: steps }, (_, i) => rMin * Math.exp((i + 0.5) * lnStep));
  const edge = Float64Array.from({ length: steps + 1 }, (_, i) => rMin * Math.exp(i * lnStep));
  const gas = new Float32Array(N * steps), dirs: [number, number, number][] = [];
  let total = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const t = i + n * j, x = 2 * (i + 0.5) / n - 1, y = 2 * (j + 0.5) / n - 1;
    const d = octDecode((i + 0.5) / n, (j + 0.5) / n), z = 1 - Math.abs(x) - Math.abs(y);
    const q = z < 0 ? [1 - Math.abs(y), 1 - Math.abs(x), z] : [x, y, z];
    dirs.push(d);
    total += out.solid[t] = Math.hypot(q[0]!, q[1]!, q[2]!) ** -3;
  }
  for (let t = 0; t < N; t++) out.solid[t]! /= total;
  const lit = (meanR: number) => {
    for (let t = 0; t < N; t++) {
      // Two texels: a clump one texel wide would stand as a round dot once the fronts are shared below.
      const width = 2 * Math.sqrt(4 * Math.PI * out.solid[t]!);
      for (let s = 0; s < steps; s++) gas[t * steps + s] = density(dirs[t]!, r[s]!, Math.max(width * r[s]!, lightCone(meanR, src.spread ?? 0, r[s]!)));
    }
  };
  lit(0);
  const age = src.ageMyr * MYR_S, unit = PC_CM ** 3 * 4 * Math.PI * ALPHA_B;
  const kind = new Uint8Array(N);
  // Light and wind over the pressure of one ionised atom per cm^3, at 1 pc.
  const force = src.plain ? 0 : (src.force ?? (LIGHT_FORCE_PER_Q + WIND_FORCE_PER_Q) * src.q) / (4 * Math.PI * PC_CM ** 2 * 1.4 * 1.67356e-24 * C_II ** 2);
  const past = src.past, light = past?.light, blasts = past?.blasts ?? [], [hold, still] = past?.outside ? holdBack(past.outside) : [0, 0];
  let vented = 0;
  // The dust share needs the density and the density needs the mean front: iterate (converges in 3).
  let f = 0.6, meanR = 0;
  for (let pass = 0; pass < (src.plain ? 4 : 8); pass++) {
    // The cone of light needs the mean front too: once it is known, read the gas again.
    if (pass === 4) lit(meanR);
    const qH = f * src.q, c = Math.sqrt(3 * qH / (4 * Math.PI * ALPHA_B * PC_CM ** 3));
    // First pass: no mean front yet, take the uncompressed one-parsec scale only as a start.
    const meanR0 = meanR > 0 ? meanR : src.rMax, nMean = meanR > 0 ? c * meanR ** -1.5 : Infinity;
    let ln = 0, ws = 0; vented = 0;
    for (let t = 0; t < N; t++) {
      let mass = 0, push = 0, blast = 0;
      let time = 0, used = 0, thin = 0, R = src.rMax, hit = 0, m1 = 0;
      for (let s = 0; s < steps; s++) {
        const rs = r[s]!, dr = edge[s + 1]! - edge[s]!, g = gas[t * steps + s]!, nII = c * rs ** -1.5;
        // A dense sector supplies the cavity's own density; a thin one what it has, or the outflow.
        const e = Math.min(Math.max(Math.min(g, nMean), nMean * outflow(rs / meanR0)), nII), du = unit * e * e * (edge[s + 1]! ** 3 - edge[s]! ** 3) / 3 / qH;
        if (past) {
          // The same step with the light and the pressures of its own time.
          const h = light ? Math.max(1e-4, lightAt(light, time / MYR_S, src.ageMyr)) : 1, then = nII * Math.sqrt(h), e1 = Math.min(Math.max(Math.min(g, nMean * Math.sqrt(h)), nMean * Math.sqrt(h) * outflow(rs / meanR0)), then);
          const du1 = unit * e1 * e1 * (edge[s + 1]! ** 3 - edge[s]! ** 3) / 3 / (qH * h), flash = g > then ? 0 : Math.min(1, Math.max(0, (1 - thin) / du1));
          const drive = then + force * h / (rs * rs), net = drive - Math.max(still, hold * rs * g);
          let v = Math.min(1, Math.sqrt(Math.max(net, 1e-4 * drive) / Math.max(g, 1e-6)));
          const after = mass * (1 - flash) + Math.max(g - then, 0) * rs * rs * dr;
          if (past.coast) {
            // Momentum of the shell, a steradian: d(p^2) = 2 m r^2 P dr; pressure alone drives it no faster than cII.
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
        // Thin gas is flashed through until it has used the photons; from there, and in dense gas, the front is pushed.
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
      // Mean radius of the absorbing gas on an unwalled side: sets the outward fade below.
      out.K[t] = used > 0 ? m1 / used / R : 0.75;
      if (hit === 1) { ln += out.solid[t]! * Math.log(R); ws += out.solid[t]!; }
    }
    if (!(ws > 0)) for (let t = 0; t < N; t++) { ln += out.solid[t]! * Math.log(out.R[t]!); ws += out.solid[t]!; }
    meanR = Math.exp(ln / ws);
    out.nII = ionisedDensity(qH, meanR);
    out.qH = qH; out.ionised = f;
    f = ionisedShare(src.q, out.nII, src.dustToGas);
  }
  out.meanR = meanR;
  // Open sides: end the map where the outward fade has finished, at the same mean radius of light.
  const V0 = shellVolume(OPEN_K, 0), x0 = (1 - 3 * V0) / OPEN_K / V0;
  for (let t = 0; t < N; t++) if (!kind[t]) out.R[t] = out.K[t]! * out.R[t]! / x0;
  // Light scattered and re-emitted inside the region reaches round a clump and fills its shadow within a few of its
  // own widths, so one narrow ray cannot stand alone: directions share their neighbours' fronts over FILL.
  // A front also fades out toward the end of the map instead of being cut there.
  const cap = Math.min(REACH * meanR, 0.85 * src.rMax), col = new Float32Array(N);
  for (let t = 0; t < N; t++) {
    const R = out.R[t]! / (1 + (out.R[t]! / cap) ** 4) ** 0.25;
    for (let s = 0; s < steps && edge[s]! < R; s++) col[t]! += gas[t * steps + s]! * (Math.min(R, edge[s + 1]!) ** 3 - edge[s]! ** 3) / 3;
    // A front near the end of the map has no wall there: its light fades toward it as on an open side.
    const f = Math.min(1, Math.max(0, (out.R[t]! / cap - 0.4) / 0.6)), far = f * f * (3 - 2 * f);
    out.R[t] = Math.log(R);
    out.K[t] = kind[t] ? out.K[t]! + (x0 - out.K[t]!) * far : x0;
    out.closed[t]! *= 1 - far;
  }
  const fill = src.plain ? FILL_TEXELS : Math.max(FILL_TEXELS, FILL * n / 3.5449077), wide = Math.min(8, Math.ceil(2 * fill));
  for (const a of [out.R, out.K, out.absorbed, out.closed, col]) {
    const was = a.slice();
    for (let t = 0; t < N; t++) {
      let sum = 0, w = 0;
      for (let b = -wide; b <= wide; b++) for (let c = -wide; c <= wide; c++) {
        const [i, j] = octWrap(t % n + b, Math.floor(t / n) + c, n), g = Math.exp(-0.5 * (b * b + c * c) / fill ** 2);
        sum += g * was[i + n * j]!; w += g;
      }
      a[t] = sum / w;
    }
  }
  for (let t = 0; t < N; t++) { out.R[t] = Math.exp(out.R[t]!); }
  // Glow thickness. Behind a wall: from the curvature of the front there
  // (convex toward the star = thin and bright). Elsewhere: match the mean
  // radius of the absorbing gas.
  const at = (i: number, j: number) => { const [a, b] = octWrap(i, j, n); return Math.log(out.R[a + n * b]!); };
  // Hot gas left after leaving at its own sound speed through the open share of the sky since each side opened.
  const kept = past?.vent ? Math.exp(-3 * HOT_SPEED / meanR * vented) : undefined;
  const nAround = Math.max(1e-3, meanDensity(gas, r, edge, steps, out, meanR));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const t = i + n * j, R = out.R[t]!;
    const h2 = 4 * Math.PI * out.solid[t]!;
    const lap = (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1) - 4 * at(i, j)) / h2;
    // Mean curvature of r = R(Omega): (lap ln R / 2 - 1) / R for small slopes.
    const convex = Math.max(0, Math.min(lap / 2 - 1, 0.5 / Math.sqrt(h2)));
    const thin = solveMean(out.K[t]!), x = thin + out.closed[t]! * (1 + convex / CONVEX - thin);
    // Wind hollow. Leaking: push against the sector's own warm pressure,
    // nII ~ R^-1.5, so radius ~ R^(3/4). Never more than 0.8 of the front.
    const local = out.nII * (R / meanR) ** -1.5;
    out.w[t] = Math.min(0.8, windRadius(src.q, nAround, local, src.ageMyr, undefined, kept) / R);
    out.K[t] = x;
    // Swept wall: everything that was inside the front and is not ionised gas now.
    const inside = Math.min(col[t]!, local * R ** 3 / 3 * (1 - out.w[t]! ** 3));
    out.swept[t] = (col[t]! - inside) / (R * R) * PC_CM;
    const nWall = local * (C_II / WALL_SIGMA) ** 2;
    out.wall[t] = Math.min(0.3 * R, Math.max(out.swept[t]! / nWall / PC_CM, 1e-3 * R));
  }
  return out;
}

/** Mean density met inside radius R (volume mean over all directions). */
function meanDensity(gas: Float32Array, r: Float64Array, edge: Float64Array, steps: number, m: FrontMap, R: number) {
  let sum = 0, vol = 0;
  for (let s = 0; s < steps && r[s]! < R; s++) {
    const v = edge[s + 1]! ** 3 - edge[s]! ** 3;
    let a = 0;
    for (let t = 0; t < m.n * m.n; t++) a += m.solid[t]! * gas[t * steps + s]!;
    sum += a * v; vol += v;
  }
  return vol > 0 ? sum / vol : 1;
}

/** K whose light profile e^(-K (1 - x)) x^2 on [0, 1] has mean radius x = m (uniform gas: 3/4). */
export function solveMean(m: number) {
  let lo = -30, hi = 30;
  for (let i = 0; i < 40; i++) {
    const K = (lo + hi) / 2;
    // int e^(-K(1-x)) x^3 dx by parts: (1 - 3 V) / K, V = shellVolume.
    const V = shellVolume(K, 0), first = Math.abs(K) < 0.05 ? 0.25 - K * 0.05 : (1 - 3 * V) / K;
    if (first / V < m) lo = K; else hi = K;
  }
  return (lo + hi) / 2;
}
