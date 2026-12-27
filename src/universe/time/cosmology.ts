// The one table of time, distance, growth and matter power. Flat, Planck 2018.
// The numbers are those of early-universe/cosmology.py, to which this is tested.
//
// sigma8 = 0.8102, not the 0.823 of cloud/cmb. Planck 2018 VI gives 0.811 +- 0.006
// (abstract, checked); 0.8102 with the other numbers here is its table 2, last
// column (from memory). The halo barrier and the census were fitted at 0.8102, and
// section 4 of docs/universe-architecture.md decided the same. 0.823 is not a rival
// measurement: it is what the CMB branch's own Boltzmann code makes of A_s.
import { FURTHEST_GYR } from '../census/cosmos';
import type { Cosmology } from '../interface';
import { cos, exp, log, pow, sin } from '../det';
import { firstLightKelvin as T0, hubbleOver100 as H, lightSpeedKmS, matterShare as OM, ordinaryMatterShare as OB, rippleStrength as S8, rippleTilt as NS } from './cosmic-numbers';

export { H, OM, OB, NS, S8, T0 };
/** Photons and three light neutrinos. */
export const OR = 4.15e-5 / (H * H), OL = 1 - OM - OR;
export const C = lightSpeedKmS, H0 = 100 * H, DH = C / H0, GYR = 977.792 / H0;
/** Mean matter, Msun per comoving Mpc^3. */
export const RHO = 2.77536627e11 * H * H * OM;
export const DELTA_C = 1.686;
export const E = (z: number) => { const a = 1 + z, a3 = a * a * a; return Math.sqrt(OM * a3 + OR * a3 * a + OL); };

/** Straight line in a table with even steps. */
const line = (t: Float64Array, x: number) => { const i = Math.max(0, Math.min(t.length - 2, Math.floor(x))), f = Math.max(0, Math.min(t.length - 1, x)) - i; return t[i]! + (t[i + 1]! - t[i]!) * f; };
/** Place of x in a rising table, as a fractional index. */
function seek(t: ArrayLike<number>, x: number) {
  let a = 0, b = t.length - 1;
  if (x <= t[0]!) return 0;
  if (x >= t[b]!) return b;
  while (b - a > 1) { const m = (a + b) >> 1; if (t[m]! <= x) a = m; else b = m; }
  return a + (x - t[a]!) / (t[b]! - t[a]!);
}

// Everything against L = ln(1 + z), 0 to ln(1e6): distance, look-back time.
const N = 8000, LTOP = log(1e6), DL = LTOP / N;
const CHI = new Float64Array(N + 1), AGE = new Float64Array(N + 1), LND = new Float64Array(N + 1), RATE = new Float64Array(N + 1);
const NF = 4000, UTOP = 6, DU = UTOP / NF;
const FUTURE_CHI = new Float64Array(NF + 1), FUTURE_AGE = new Float64Array(NF + 1), FUTURE_LND = new Float64Array(NF + 1), FUTURE_RATE = new Float64Array(NF + 1);
{
  // Simpson over each step
  const f = (l: number) => { const a = exp(l); return a / E(a - 1); }, g = (l: number) => 1 / E(exp(l) - 1);
  let f0 = f(0), g0 = g(0);
  for (let i = 1; i <= N; i++) {
    const l = i * DL, f1 = f(l), g1 = g(l);
    CHI[i] = CHI[i - 1]! + DH * DL / 6 * (f0 + 4 * f(l - DL / 2) + f1);
    AGE[i] = AGE[i - 1]! + GYR * DL / 6 * (g0 + 4 * g(l - DL / 2) + g1);
    f0 = f1; g0 = g1;
  }
  const whole = AGE[N]! + GYR / (2 * E(1e6 - 1));
  for (let i = 0; i <= N; i++) AGE[i] = whole - AGE[i]!;
  FUTURE_AGE[0] = AGE[0]!;
  const ff = (u: number) => { const invA = exp(-u); return invA / E(invA - 1); };
  const gf = (u: number) => 1 / E(exp(-u) - 1);
  let ff0 = ff(0), gf0 = gf(0);
  for (let i = 1; i <= NF; i++) {
    const u = i * DU, ff1 = ff(u), gf1 = gf(u);
    FUTURE_CHI[i] = FUTURE_CHI[i - 1]! + DH * DU / 6 * (ff0 + 4 * ff(u - DU / 2) + ff1);
    FUTURE_AGE[i] = FUTURE_AGE[i - 1]! + GYR * DU / 6 * (gf0 + 4 * gf(u - DU / 2) + gf1);
    ff0 = ff1; gf0 = gf1;
  }
  // growth: D'' with radiation, from the Meszaros solution at a = 1e-5
  const M = N, x0 = log(1e-5), h = -x0 / M, xs = new Float64Array(M + 1), ds = new Float64Array(M + 1), fs = new Float64Array(M + 1);
  const rhs = (x: number, d: number, v: number) => {
    const a = exp(x), m = OM / (a * a * a), r = OR / (a * a * a * a), e2 = m + r + OL;
    return -(2 + (-3 * m - 4 * r) / (2 * e2)) * v + 1.5 * m / e2 * d;
  };
  const s = 1e-5 * OM / OR;
  let d = 1 + 1.5 * s, v = 1.5 * s;
  xs[0] = x0; ds[0] = d; fs[0] = v / d;
  for (let i = 1; i <= M; i++) {
    const t = x0 + (i - 1) * h;
    const a1 = v, b1 = rhs(t, d, v), a2 = v + h / 2 * b1, b2 = rhs(t + h / 2, d + h / 2 * a1, v + h / 2 * b1);
    const a3 = v + h / 2 * b2, b3 = rhs(t + h / 2, d + h / 2 * a2, v + h / 2 * b2), a4 = v + h * b3, b4 = rhs(t + h, d + h * a3, v + h * b3);
    d += h / 6 * (a1 + 2 * a2 + 2 * a3 + a4); v += h / 6 * (b1 + 2 * b2 + 2 * b3 + b4);
    xs[i] = x0 + i * h; ds[i] = d; fs[i] = v / d;
  }
  const dNow = d;
  for (let i = 0; i <= N; i++) {
    const u = Math.max(0, Math.min(M - 1e-9, (-i * DL - x0) / h)), k = Math.floor(u), w = u - k;
    LND[i] = log(ds[k]!) * (1 - w) + log(ds[k + 1]!) * w - log(dNow); RATE[i] = fs[k]! * (1 - w) + fs[k + 1]! * w;
  }
  FUTURE_LND[0] = 0;
  FUTURE_RATE[0] = v / dNow;
  for (let i = 1; i <= NF; i++) {
    const t = (i - 1) * DU;
    const a1 = v, b1 = rhs(t, d, v), a2 = v + DU / 2 * b1, b2 = rhs(t + DU / 2, d + DU / 2 * a1, v + DU / 2 * b1);
    const a3 = v + DU / 2 * b2, b3 = rhs(t + DU / 2, d + DU / 2 * a2, v + DU / 2 * b2), a4 = v + DU * b3, b4 = rhs(t + DU, d + DU * a3, v + DU * b3);
    d += DU / 6 * (a1 + 2 * a2 + 2 * a3 + a4); v += DU / 6 * (b1 + 2 * b2 + 2 * b3 + b4);
    FUTURE_LND[i] = log(d) - log(dNow);
    FUTURE_RATE[i] = v / d;
  }
}
const at = (z: number) => log(1 + z) / DL;
const futureAt = (z: number) => -log(Math.max(exp(-UTOP), 1 + z)) / DU;
/** Comoving distance, Mpc. */
export const chiAt = (z: number) => z >= 0 ? line(CHI, at(z)) : -line(FUTURE_CHI, futureAt(z));
export const zAtChi = (chi: number) => chi >= 0 ? exp(seek(CHI, chi) * DL) - 1 : exp(-seek(FUTURE_CHI, -chi) * DU) - 1;
/** Gyr since the start. */
export const ageAt = (z: number) => z >= 0 ? line(AGE, at(z)) : line(FUTURE_AGE, futureAt(z));
export const growth = (z: number) => exp(z >= 0 ? line(LND, at(z)) : line(FUTURE_LND, futureAt(z)));
/** d ln D / d ln a. */
export const growthRate = (z: number) => z >= 0 ? line(RATE, at(z)) : line(FUTURE_RATE, futureAt(z));
const LNDUP = Float64Array.from(LND, x => -x);
export const zAtGrowth = (D: number) => D <= 1 ? exp(seek(LNDUP, -log(D)) * DL) - 1 : exp(-seek(FUTURE_LND, log(D)) * DU) - 1;
/** Second order growth, -(3/7) D^2 Om(z)^(-1/143) (Bouchet et al. 1995, from memory; as the Python). */
export const growth2 = (z: number) => { const a = 1 + z, e = E(z), D = growth(z); return -3 / 7 * D * D * pow(OM * a * a * a / (e * e), -1 / 143); };

/** Conformal time from the start to now, Mpc. */
export const ETA_NOW = CHI[N]! + DH / Math.sqrt(OR) / 1e6;
export const etaOf = (z: number) => ETA_NOW - chiAt(z);
export const zOfEta = (eta: number) => zAtChi(ETA_NOW - eta);
// source: the catalogue's original inversion range, 0 ≤ redshift ≤ 40, extended into the future up to FURTHEST_GYR.
const lookback = Float64Array.from(AGE, t => -t);
export const zAtAge = (ageGyr: number) => ageGyr <= AGE[0]! ? Math.min(40, exp(seek(lookback, -ageGyr) * DL) - 1) : exp(-seek(FUTURE_AGE, Math.min(FURTHEST_GYR, ageGyr)) * DU) - 1;
export const ETA_LAW_END = Math.floor(etaOf(zAtAge(FURTHEST_GYR)) - ETA_NOW) + ETA_NOW;
/** Time is asked for in steps of 1 Mpc of conformal time (3.3 Myr today), so that the same galaxy asked for twice is the same to the last bit. */
export const snap = (eta: number) => Math.min(ETA_LAW_END, Math.round(eta - ETA_NOW) + ETA_NOW);
export const COSMOLOGY: Cosmology = {
  eta: a => etaOf(1 / a - 1), a: eta => 1 / (1 + zOfEta(eta)), age: a => ageAt(1 / a - 1), growth: a => growth(1 / a - 1),
  etaNow: ETA_NOW, chiMax: chiAt(1090),
};

// --- matter power: Eisenstein & Hu 1998 with wiggles, as the Python ----------------
export function transfer(k: number) {
  const t27 = T0 / 2.7, om = OM * H * H, ob = OB * H * H, t2 = t27 * t27;
  const zeq = 2.5e4 * om / (t2 * t2), keq = 0.0746 * om / t2;
  const b1 = 0.313 * pow(om, -0.419) * (1 + 0.607 * pow(om, 0.674)), b2 = 0.238 * pow(om, 0.223);
  const zd = 1291 * pow(om, 0.251) / (1 + 0.659 * pow(om, 0.828)) * (1 + b1 * pow(ob, b2));
  const Rz = (z: number) => 31.5 * ob / (t2 * t2) * (1e3 / z), rd = Rz(zd), rq = Rz(zeq);
  const s = 2 / (3 * keq) * Math.sqrt(6 / rq) * log((Math.sqrt(1 + rd) + Math.sqrt(rd + rq)) / (1 + Math.sqrt(rq)));
  const ks = 1.6 * pow(ob, 0.52) * pow(om, 0.73) * (1 + pow(10.4 * om, -0.95)), q = k / (13.41 * keq), fb = OB / OM, fc = 1 - fb;
  const a1 = pow(46.9 * om, 0.670) * (1 + pow(32.1 * om, -0.532)), a2 = pow(12.0 * om, 0.424) * (1 + pow(45.0 * om, -0.582));
  const ac = pow(a1, -fb) * pow(a2, -fb * fb * fb), bb1 = 0.944 / (1 + pow(458 * om, -0.708)), bb2 = pow(0.395 * om, -0.0266);
  const bc = 1 / (1 + bb1 * (pow(fc, bb2) - 1));
  const tz = (a: number, b: number) => { const c = 14.2 / a + 386 / (1 + 69.9 * pow(q, 1.08)), l = log(2.718281828459045 + 1.8 * b * q); return l / (l + c * q * q); };
  const x4 = k * s / 5.4, f = 1 / (1 + x4 * x4 * x4 * x4), tc = f * tz(1, bc) + (1 - f) * tz(ac, bc);
  const y = (1 + zeq) / (1 + zd), sq = Math.sqrt(1 + y), G = y * (-6 * sq + (2 + 3 * y) * log((sq + 1) / (sq - 1)));
  const ab = 2.07 * keq * s * pow(1 + rd, -0.75) * G, node = 8.41 * pow(om, 0.435);
  const bbb = 0.5 + fb + (3 - 2 * fb) * Math.sqrt(295.84 * om * om + 1), n1 = node / (k * s), st = s / pow(1 + n1 * n1 * n1, 1 / 3);
  const x = k * st, n2 = bbb / (k * s), u = k * s / 5.2;
  const tb = (tz(1, 1) / (1 + u * u) + ab / (1 + n2 * n2 * n2) * exp(-pow(k / ks, 1.4))) * (x < 1e-6 ? 1 : sin(x) / x);
  return fb * tb + fc * tc;
}
const NK = 4096, LK0 = log(1e-5), DK = (log(1e4) - LK0) / (NK - 1), LNP = new Float64Array(NK), K = new Float64Array(NK);
for (let i = 0; i < NK; i++) { const k = K[i] = exp(LK0 + i * DK), t = transfer(k); LNP[i] = NS * log(k) + log(t * t); }
function rms(R: number) {
  let s = 0;
  for (let i = 0; i < NK; i++) {
    const k = K[i]!, x = k * R, w = x < 0.02 ? 1 - x * x / 10 : 3 * (sin(x) - x * cos(x)) / (x * x * x);
    s += exp(LNP[i]!) * w * w * k * k * k * DK * (i === 0 || i === NK - 1 ? 0.5 : 1);
  }
  return Math.sqrt(s / (2 * 9.869604401089358));
}
const LNAMP = 2 * log(S8 / rms(8 / H));
/** Linear matter power today, Mpc^3. */
export const power = (k: number) => exp(LNAMP + line(LNP, (log(Math.max(k, 1e-12)) - LK0) / DK));

const NR = 200, LR0 = log(3e-3), DR = (log(200) - LR0) / (NR - 1);
let lnSigma: Float64Array | undefined;
/** rms of the linear field today in a ball of comoving radius R. */
export function sigmaR(R: number) {
  const t = lnSigma ??= Float64Array.from({ length: NR }, (_, i) => LNAMP / 2 + log(rms(exp(LR0 + i * DR))));
  return exp(line(t, (log(R) - LR0) / DR));
}
export const radiusOf = (M: number) => pow(3 * M / (12.566370614359172 * RHO), 1 / 3);
export const massIn = (R: number) => 12.566370614359172 / 3 * RHO * R * R * R;
export const sigmaM = (M: number) => sigmaR(radiusOf(M));
/** Sheth & Tormen 1999: haloes per Mpc^3 per ln M. */
export function haloCount(M: number, D: number) {
  const s = sigmaM(M), nu = DELTA_C / (s * D), slope = -(log(sigmaM(M * 1.05)) - log(sigmaM(M / 1.05))) / (2 * log(1.05)), x = 0.707 * nu * nu;
  return RHO / M * 0.3222 * Math.sqrt(2 * 0.707 / 3.141592653589793) * (1 + pow(x, -0.3)) * nu * exp(-x / 2) * slope;
}
/** Tinker et al. 2010 bias, 200 times the mean: checked against two published tables of the numbers (search excerpts). */
export function haloBias(M: number, D: number) {
  const nu = DELTA_C / (sigmaM(M) * D), y = log(200) / 2.302585092994046, x = exp(-pow(4 / y, 4)), A = 1 + 0.24 * y * x, a = 0.44 * y - 0.88;
  const p = pow(nu, a);
  return 1 - A * p / (p + pow(DELTA_C, a)) + 0.183 * pow(nu, 1.5) + (0.019 + 0.107 * y + 0.19 * x) * pow(nu, 2.4);
}
