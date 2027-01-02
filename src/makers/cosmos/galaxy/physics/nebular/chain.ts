import * as det from '../../../../../core/math/det';
import { smoothstep01 as smooth } from '../../../../../core/math/smooth';
import { gravityCm3GS2, lightSpeedCmS, solarMassG } from '../../../../../core/physics/constants';
// source: docs/objects/nebula-census.md. ABS denotes abstract or search extract, D derived, A assumed, P memory.
import { ALPHA_B, PC_CM } from '../gas/light/ionisation';

const table = (rows: readonly (readonly [number, number])[], x: number) => {
  if (x <= rows[0]![0]) return rows[0]![1];
  for (let i = 1; i < rows.length; i++) if (x <= rows[i]![0]) {
    const [a, u] = rows[i - 1]!, [b, v] = rows[i]!;
    return u + (v - u) * (x - a) / (b - a);
  }
  return rows[rows.length - 1]![1];
};

// source: associationClock in star-clusters.ts, one complex per slot per cycle.
// source: census.ts, the remnant age window in kyr
export const BLAST_WINDOW = 500;
export const CYCLE = 72;
// source: Corbelli+2017 (M33, 4 and 14 Myr)
export const CLOUD_WAIT = 4, CLOUD_ALL = 14;
// source: ESTIMATE, H2 share in clouds
export const CLOUD_SHARE = 0.7;
// source: ESTIMATE, 100-200 Msun/pc^2 in inner MW
export const CLOUD_COLUMN = 100;
export const H_PER_MSUN_PC3 = solarMassG / (1.36 * 1.67356e-24 * det.whole(PC_CM, 3));
// source: ESTIMATE (Msun)
export const COMPLEX_MIN = 100, CLUSTER_MIN = 50;
// source: Johnson+2017; Wainer+2022 (power 1.1; const set on M31/M33)
export const TOP_AT = 1.5e-3, TOP_MASS = 5.7e3, TOP_POWER = 1.1;
// source: ESTIMATE
export const COMPLEX_OVER_CLUSTER = 10;
export const clusterTop = (sfrPerKpc2: number) => Math.min(1e6, Math.max(500, TOP_MASS * det.pow((sfrPerKpc2 / TOP_AT), TOP_POWER)));
// source: Kruijssen 2012 MNRAS 426 3008 Fig. 6; Adamo et al. 2015 MNRAS 452 246 Table 2 (sfrPerKpc2 in Msun yr^-1 kpc^-2). ESTIMATE, .68, .095 and .55 are a curve laid by hand through their points
export const boundClusterShare = (sfrPerKpc2: number) =>
  sfrPerKpc2 > 0 ? 0.68 / (1 + det.pow(0.095 / sfrPerKpc2, 0.55)) : 0;
// source: Weidner, Kroupa & Larsen 2004 MNRAS 350 1503 Section 3: largest cluster formed in one epoch (CLOUD_ALL) from a beta = 2 mass function and bound share
export const maxClusterMass = (sfrMsunPerYr: number, sfrPerKpc2: number) => {
  const epochMass = sfrMsunPerYr * 1e6 * CLOUD_ALL;
  return Math.min(boundClusterShare(sfrPerKpc2) * epochMass, epochMass / COMPLEX_OVER_CLUSTER);
};

// source: Rice+2016 (clouds -1.6..-2.2; clusters -2)
export const massOf = (u: number, lo: number, hi: number) => 1 / (1 / lo - u * (1 / lo - 1 / hi));
export const meanMass = (lo: number, hi: number) => hi > lo * 1.0001 ? det.log(hi / lo) / (1 / lo - 1 / hi) : lo;

// source: Rice+2016 (Msun; 1.5e6 outer to 1e7 inner MW)
export const cloudTop = (column: number) => 1.5e6 * det.pow((1e7 / 1.5e6), smooth(det.log(1.5), det.log(10), det.log(Math.max(column, 1e-3))));
export const cloudMass = (stars: number, efficiency: number, top: number) => Math.max(stars / 0.3, 1 / (efficiency / stars + 1 / top));

// source: ESTIMATE, Lee+2016 (t^2 collapse)
export const birthStage = (u: number) => Math.sqrt(u);

export const cloudRadius = (msun: number) => Math.sqrt(msun / (Math.PI * CLOUD_COLUMN));
export const cloudDensity = (msun: number) => 3 * CLOUD_COLUMN / (4 * cloudRadius(msun)) * H_PER_MSUN_PC3;
// source: ESTIMATE, one crossing at 0.7 R^0.5 km/s
export const spreadMyr = (cloudPc: number) => Math.min(CLOUD_ALL - CLOUD_WAIT, 1.0 * Math.sqrt(cloudPc));

// source: ESTIMATE, Reid+2019 masers (kpc)
export const armSpread = (rKpc: number) => Math.min(0.6, Math.max(0.05, Math.min(0.336 + 0.036 * (rKpc - 8.15), 0.12 * rKpc)));

// source: Kroupa IMF (8-120 Msun)
export const HEAVY_PER_MSUN = 0.0105, HEAVY_MIN = 8, HEAVY_MAX = 120, IMF_SLOPE = 1.3;
const hiEdge = det.pow(HEAVY_MAX, -IMF_SLOPE), loEdge = det.pow(HEAVY_MIN, -IMF_SLOPE);
export const starMass = (u: number) => det.pow((loEdge - u * (loEdge - hiEdge)), (-1 / IMF_SLOPE));
// source: ESTIMATE, Martins+2005 calibration (log10 photons/s)
const Q_ROWS = [[8, 43.8], [10, 45.2], [12, 46.3], [15, 47.3], [18, 47.9], [22, 48.35], [26, 48.63], [31, 48.96], [37, 49.22], [45, 49.45], [58, 49.68], [85, 49.95], [120, 50.15]] as const;
// source: ESTIMATE, Ekstroem+2012 (Myr)
const LIFE_ROWS = [[8, 40], [9, 33], [12, 19.5], [15, 14.5], [20, 9.8], [25, 7.7], [32, 6.2], [40, 5.2], [60, 4.0], [85, 3.4], [120, 3.0]] as const;
const GRID = 512, lnLo = det.log(HEAVY_MIN), lnStep = det.log(HEAVY_MAX / HEAVY_MIN) / (GRID - 1);
const qGrid = Float64Array.from({ length: GRID }, (_, i) => det.pow10(table(Q_ROWS.map(([m, q]) => [det.log(m), q] as const), lnLo + i * lnStep)));
const lifeGrid = Float64Array.from({ length: GRID }, (_, i) => det.exp(table(LIFE_ROWS.map(([m, t]) => [det.log(m), det.log(t)] as const), lnLo + i * lnStep)));
const onGrid = (g: Float64Array, m: number) => { const x = Math.min(GRID - 1.001, Math.max(0, (det.log(m) - lnLo) / lnStep)), i = Math.floor(x); return g[i]! + (x - i) * (g[i + 1]! - g[i]!); };
export const starQ = (m: number) => onGrid(qGrid, m);
export const starLife = (m: number) => onGrid(lifeGrid, m);
export function dyingMass(ageMyr: number) {
  let lo = HEAVY_MIN, hi = HEAVY_MAX;
  for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); if (starLife(m) > ageMyr) lo = m; else hi = m; }
  return Math.sqrt(lo * hi);
}
// source: Shenar+2020 (MW/LMC/SMC limits); ESTIMATE for WR duration
export const WR_MYR = 0.45;
export const wrFrom = (logZ: number) => det.exp(table([[-0.85, det.log(37)], [-0.37, det.log(23)], [0, det.log(18)]], logZ));
export const wrTime = (msun: number, logZ: number) => { const from = wrFrom(logZ); return msun > from ? WR_MYR * (1 - det.whole((from / msun), 2)) : 0; };

// source: ESTIMATE, 1.3x Kennicutt & Evans 2012 steady yield
export const starFade = (x: number) => x < 0.3 ? 1 : x < 1 ? det.pow10((-(x - 0.3) / 0.7)) : 0;
const FADE_MEAN = 0.3 + 0.7 * 0.9 / Math.LN10;

export const windStage = (x: number) => ({ holes: 0.12 + 0.45 * smooth(0.25, 1.05, x), clumped: 0.21 + 0.56 * smooth(0.25, 0.95, x), spread: 0.02 + 0.4 * smooth(0.2, 1.05, x) });
// source: ESTIMATE, 12 pc bubble, 5-10 pc slow wind (pc, Myr)
export const windBubble = (myr: number) => Math.max(1.2, 12 * det.pow(Math.min(1, myr / WR_MYR), 0.8));

export const PHOTON_MYR_PER_MSUN = (() => {
  let sum = 0;
  for (let i = 0; i < 4000; i++) { const m = starMass((i + 0.5) / 4000); sum += starQ(m) * starLife(m); }
  return FADE_MEAN * HEAVY_PER_MSUN * sum / 4000;
})();

const C_II = 11.4 * 1.0227;   // source: Sound speed of gas at 10⁴ K in pc/Myr.
// source: Strömgren ionisation equilibrium.
export const stromgren = (q: number, n: number) => det.cbrt(3 * q / (4 * Math.PI * ALPHA_B * n * n)) / PC_CM;
export const ionisedN = (q: number, r: number) => Math.sqrt(3 * q / (4 * Math.PI * ALPHA_B * det.whole((r * PC_CM), 3)));

// source: Derived cloud pressure (π/2) G Σ², 4.6e-11 dyn/cm² at 100 solar masses per pc².
const G_CGS = gravityCm3GS2, GRAM_CM2 = solarMassG / (PC_CM * PC_CM);
export const CLOUD_PRESSURE = Math.PI / 2 * G_CGS * det.whole((CLOUD_COLUMN * GRAM_CM2), 2);
// source: ESTIMATE, Hunt & Hirashita 2009 (n_e D = 630 at 37 pc)
const HOLD_PC = 18.5, HOLD_POWER = 0.7;
// source: Twice the photon momentum, 6e-11 erg per ionising photon for a 40,000 K star.
const PUSH_PER_Q = 2 * 6e-11 / lightSpeedCmS;
// source: Corbelli+2017 (M33, 10 Myr cloud clearing)
const CLEAR = [3, CLOUD_ALL - CLOUD_WAIT] as const;
export function regionRadius(q: number, t: number, cloudPc: number, nCloud: number, nDisc: number) {
  const r = frontIn(q, t, cloudPc, nCloud, nDisc), gone = smooth(CLEAR[0], CLEAR[1], t);
  if (!(r > 0) || !(gone > 0)) return r;
  return Math.max(r, Math.min(stromgren(q, nDisc * det.pow((nCloud / nDisc), (1 - gone))), frontIn(q, CLEAR[0], cloudPc, nCloud, nDisc) + 2 * C_II * (t - CLEAR[0])));
}
function frontIn(q: number, t: number, cloudPc: number, nCloud: number, nDisc: number) {
  if (!(q > 0) || t <= 0) return 0;
  const K = nCloud * cloudPc, g = Math.sqrt(3 * q / (4 * Math.PI * ALPHA_B * det.whole(PC_CM, 3)));
  const r0 = Math.max(1e-3, Math.min(det.whole((g / K), 2), cloudPc)), a = 1.25 * C_II * Math.sqrt(g / K);
  const push = PUSH_PER_Q * q, sec = 3.156e13;
  const hold = CLOUD_PRESSURE * det.pow(HOLD_PC, HOLD_POWER);
  const warmEnd = det.pow((g * 2.2 * 1.38e-16 * 1e4 / hold), (1 / (1.5 - HOLD_POWER))), pushEnd = det.pow((push / (4 * Math.PI * hold * (PC_CM * PC_CM))), (1 / (2 - HOLD_POWER)));
  const at = (x: number) => {
    const warm = Math.min(det.pow((det.pow(r0, 1.25) + a * x), 0.8), Math.max(r0, warmEnd));
    const pushed = Math.min(det.cbrt(3 * push * det.whole((x * sec), 2) / (2 * Math.PI * CLOUD_COLUMN * GRAM_CM2)) / PC_CM, pushEnd);
    return det.cbrt(det.whole(warm, 3) + det.whole(pushed, 3));
  };
  const r = at(t);
  if (r <= cloudPc) return r;
  let lo = 0, hi = t;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (at(m) < cloudPc) lo = m; else hi = m; }
  return Math.max(cloudPc, Math.min(cloudPc + 2 * C_II * (t - hi), stromgren(q, nDisc)));
}

// source: ESTIMATE, Martins+2005 (K)
export const starKelvin = (m: number) => table([[8, 21000], [12, 27000], [15, 30500], [20, 34000], [26, 37000], [37, 41000], [58, 44600], [120, 48000]], m);
export const ionParameter = (q: number, rPc: number, n: number) => det.log10(q / (4 * Math.PI * det.whole((rPc * PC_CM), 2) * n * lightSpeedCmS));
export const o3Edge = (kelvin: number, logU: number) =>
  Math.min(1, Math.max(0.03, table([[30000, 1], [32000, 0.62], [36000, 0.42], [40000, 0.24], [45000, 0.11], [50000, 0.05]], kelvin) * det.pow10((-0.45 * (logU + 2.3)))));

export const heldShare = (r: number, cloudPc: number) => 0.75 - 0.5 * smooth(-1.6, 0.2, det.log(Math.max(r, 1e-3) / cloudPc));

// source: ESTIMATE, 1/10 of 1e51 erg blasts, 10 km/s stop (pc)
const BUBBLE_ENERGY = 0.1;
export function bubbleRadius(msun: number, ageMyr: number, n: number) {
  if (ageMyr <= 0) return 0;
  const l38 = BUBBLE_ENERGY * HEAVY_PER_MSUN * msun * 1e51 / (40 * 3.156e13) / 1e38, at = (t: number) => 267 * det.pow((l38 / n), 0.2) * det.pow((t / 10), 0.6);
  const stop = 10 * det.pow((0.6 * 267 * det.pow((l38 / n), 0.2) / 10 / 10.2), 2.5);
  return at(Math.min(ageMyr, stop, 40));
}

/** Type Ia per Msun formed over 13.7 Gyr and the slope of their delay (Maoz & Graur 2017 ABS), none before 40 Myr. */
const IA_TOTAL = 1.3e-3, IA_SLOPE = 1.1, IA_FROM = 0.04, HUBBLE = 13.7;
const iaNorm = IA_TOTAL * (IA_SLOPE - 1) / (det.pow(IA_FROM, (1 - IA_SLOPE)) - det.pow(HUBBLE, (1 - IA_SLOPE)));
const iaMean = (a: number, b: number) => { a = Math.max(a, IA_FROM); return b > a ? iaNorm * (det.pow(a, (1 - IA_SLOPE)) - det.pow(b, (1 - IA_SLOPE))) / (IA_SLOPE - 1) : 0; };
// source: ESTIMATE, 10 Gyr burst/exponential disc
export function iaPerCentury(stars: number, bulge: number, sfr: number, living = 0.6) {
  const old = stars * bulge / living * iaNorm * det.pow10(-IA_SLOPE), disc = stars * (1 - bulge) / living, now = sfr * 1e9;
  let lo = -1, hi = 3;
  for (let i = 0; i < 50; i++) { const k = (lo + hi) / 2, m = Math.abs(k) < 1e-6 ? 10 * now : now * det.expm1(10 * k) / k; if (m < disc) lo = k; else hi = k; }
  const k = (lo + hi) / 2;
  let young = 0;
  for (let i = 0; i < 400; i++) {
    const a = IA_FROM * det.pow((10 / IA_FROM), (i / 400)), b = IA_FROM * det.pow((10 / IA_FROM), ((i + 1) / 400));
    young += now * det.exp(k * Math.sqrt(a * b)) * iaMean(a, b);
  }
  if (now * det.expm1(10 * 3) / 3 < disc) young = disc * iaNorm * det.pow(8, -IA_SLOPE);
  return (old + young) / 1e7;
}
