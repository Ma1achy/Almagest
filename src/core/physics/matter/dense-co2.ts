import { boltzmannJK, gasConstantJMolK } from '../constants';
// source: Peng & Robinson 1976, Ind. Eng. Chem. Fundam. 15:59-64; Stokes-Kirchhoff classical loss & Landau-Teller CO2 vibrational relaxation (4 modes: 667x2, 1333, 2349 cm^-1).
const R = gasConstantJMolK, KB = boltzmannJK, M = 0.0440098;
export const ATM = 101325;
const TC = 304.13, PC = 7.3773e6, W = 0.22394, B = 0.07780 * R * TC / PC, A0 = 0.45724 * (R * TC) ** 2 / PC;
const K = 0.37464 + 1.54226 * W - 0.26992 * W * W, S2 = Math.SQRT2;
const alpha = (T: number): number => (1 + K * (1 - Math.sqrt(T / TC))) ** 2, a = (T: number): number => A0 * alpha(T);
const da = (T: number): number => -A0 * K * Math.sqrt(alpha(T) / (T * TC));
const dda = (T: number): number => A0 * K * (1 + K) / (2 * T * Math.sqrt(T * TC));
const press = (T: number, v: number): number => R * T / (v - B) - a(T) / (v * v + 2 * B * v - B * B);

function volume(T: number, p: number): number {
  let lo = B * 1.0001, hi = Math.max(4 * R * T / p, 10 * B);
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (press(T, m) > p) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

export const density = (T: number, p: number): number => M / volume(T, p);

// source: CO2 vibrational characteristic temperatures Theta_v = h c nu / k_B: 960 K (x2), 1918 K, 3380 K.
const vib = (T: number): number => [960, 960, 1918, 3380].reduce((s, q) => {
  const x = q / T, e = Math.exp(-x);
  return s + x * x * e / (1 - e) ** 2;
}, 0);

export interface DenseAir {
  T: number; p: number; rho: number; sound: number; cp: number; gamma: number;
  visc: number; cond: number; bend: number; scatter: [number, number, number]; soft: number; swell: number;
}

export function denseCo2(T: number, p: number): DenseAir {
  const v = volume(T, p), q = v * v + 2 * B * v - B * B;
  const pv = -R * T / (v - B) ** 2 + a(T) * (2 * v + 2 * B) / (q * q), pt = R / (v - B) - da(T) / q;
  const cv = (2.5 + vib(T)) * R + T * dda(T) / (2 * S2 * B) * Math.log((v + (1 + S2) * B) / (v + (1 - S2) * B));
  const cp = cv - T * pt * pt / pv, rho = M / v, soft = -1 / (v * pv);
  const rr = rho / 467.6;
  const visc = 2.32e-5 * (T / 483) ** 0.8 * (1 + 0.25 * rr + 0.75 * rr * rr);
  const cond = 0.0325 * (T / 483) ** 1.2 * (1 + 1.0 * rr + 0.9 * rr * rr);
  // source: Lorentz-Lorenz refractivity from 4.49e-4 at 1.977 kg/m3, and Einstein-Smoluchowski Rayleigh scattering with depolarization factor 1.15.
  const L = 2 / 3 * 4.49e-4 / 1.977 * rho, n = Math.sqrt((1 + 2 * L) / (1 - L)), e = n * n, de = (e - 1) * (e + 2) / 3;
  const sc = (l: number): number => 1.15 * 8 * Math.PI ** 3 / 3 / l ** 4 * de * de * KB * T * soft;
  return { T, p, rho, sound: v * Math.sqrt(-cp / cv * pv / M), cp: cp / M, gamma: cp / cv, visc, cond, bend: n - 1, scatter: [sc(620e-9), sc(550e-9), sc(465e-9)], soft, swell: pt * soft };
}

// source: Stokes-Kirchhoff classical visco-thermal attenuation + Landau-Teller vibrational relaxation (tau = 2.5e-6 s at 1 kg/m3, 483 K).
export function denseCo2Loss(q: DenseAir, fHz: number): number {
  const w = 2 * Math.PI * fHz;
  const classical = w * w / (2 * q.rho * q.sound ** 3) * (4 / 3 * q.visc + (q.gamma - 1) * q.cond / q.cp);
  const cv = vib(q.T), c0 = 2.5;
  const tau = 2.5e-6 * Math.exp(42 * (q.T ** (-1 / 3) - 483 ** (-1 / 3))) / q.rho, x = w * tau;
  return classical + Math.PI * cv / ((c0 + 1) * (c0 + cv)) * x / (1 + x * x) * fHz / q.sound;
}

export const carriesM = (q: DenseAir, fHz: number): number => 2.3026 / denseCo2Loss(q, fHz);

export function column(T: number, p0: number, g: number, depth: number, n = 200): DenseAir { let p = p0; for (let i = 0; i < n; i++) { const h = depth / n, k = density(T, p) * g; p += h * density(T, p + k * h / 2) * g; } return denseCo2(T, p); }
// source: ESTIMATE, turbulent convection Nu = 0.13 Ra^(1/3) (W/m2/K)
export const rise = (q: DenseAir, dT: number, g: number): number => 0.13 * q.cond * (g * q.swell * Math.abs(dT) * q.rho ** 2 * q.cp / (q.visc * q.cond)) ** (1 / 3);
export const curve = (q: DenseAir, dT: number, h: number): number => q.bend * q.swell * dT / h;
// source: ESTIMATE, Schiller-Naumann drag (m/s)
export function sinks(q: DenseAir, r: number, dense: number, g: number): number { let v = 2 / 9 * (dense - q.rho) * g * r * r / q.visc; for (let i = 0; i < 60; i++) { const re = 2 * r * v * q.rho / q.visc, k = 2 / 9 * (dense - q.rho) * g * r * r / q.visc / (1 + 0.15 * re ** 0.687); v = Math.sqrt(v * k); } return v; }
