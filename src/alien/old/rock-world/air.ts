// Dense carbon dioxide as air: how heavy it is at a depth, how fast and how far sound and light go in it, how it bends light, how it carries heat.
// Exact up to the state law (Peng and Robinson 1976, PRIOR) and the molecule's four vibrations. Error against measured carbon dioxide: density a few parts in a hundred here, more near 304 K. SI units.
export const R = 8.314462, KB = 1.380649e-23, M = 0.0440098, ATM = 101325;
const TC = 304.13, PC = 7.3773e6, W = 0.22394, B = 0.07780 * R * TC / PC, A0 = 0.45724 * (R * TC) ** 2 / PC, K = 0.37464 + 1.54226 * W - 0.26992 * W * W, S2 = Math.SQRT2;
const alpha = (T: number): number => (1 + K * (1 - Math.sqrt(T / TC))) ** 2, a = (T: number): number => A0 * alpha(T);
const da = (T: number): number => -A0 * K * Math.sqrt(alpha(T) / (T * TC)), dda = (T: number): number => A0 * K * (1 + K) / (2 * T * Math.sqrt(T * TC));
/** Pa at a molar volume. */
const press = (T: number, v: number): number => R * T / (v - B) - a(T) / (v * v + 2 * B * v - B * B);
/** Molar volume at a pressure; above 304 K there is one root. */
export function volume(T: number, p: number): number { let lo = B * 1.0001, hi = Math.max(4 * R * T / p, 10 * B); for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (press(T, m) > p) lo = m; else hi = m; } return (lo + hi) / 2; }
export const density = (T: number, p: number): number => M / volume(T, p);
/** Heat held by the four vibrations (667 twice, 1333, 2349 per cm), in R. */
export const vib = (T: number): number => [960, 960, 1918, 3380].reduce((s, q) => { const x = q / T, e = Math.exp(-x); return s + x * x * e / (1 - e) ** 2; }, 0);
export interface Air { T: number; p: number; rho: number; /** m/s */ sound: number; /** J/kg/K */ cp: number; gamma: number; /** Pa s, W/m/K */ visc: number; cond: number; /** index less 1, for green light */ bend: number; /** share lost to scatter, 1/m, at 620, 550, 465 nm */ scatter: [number, number, number]; /** 1/Pa */ soft: number; /** 1/K, swelling with heat */ swell: number }
export function air(T: number, p: number): Air {
  const v = volume(T, p), q = v * v + 2 * B * v - B * B, pv = -R * T / (v - B) ** 2 + a(T) * (2 * v + 2 * B) / (q * q), pt = R / (v - B) - da(T) / q;
  const cv = (2.5 + vib(T)) * R + T * dda(T) / (2 * S2 * B) * Math.log((v + (1 + S2) * B) / (v + (1 - S2) * B)), cp = cv - T * pt * pt / pv, rho = M / v, soft = -1 / (v * pv);
  // thickness and heat flow: dilute values by power laws, raised with density (forms PRIOR, within some 15 % below 500 kg/m3)
  const rr = rho / 467.6, visc = 2.32e-5 * (T / 483) ** 0.8 * (1 + 0.25 * rr + 0.75 * rr * rr), cond = 0.0325 * (T / 483) ** 1.2 * (1 + 1.0 * rr + 0.9 * rr * rr);
  // Lorentz and Lorenz, from 4.49e-4 at 1.977 kg/m3
  const L = 2 / 3 * 4.49e-4 / 1.977 * rho, n = Math.sqrt((1 + 2 * L) / (1 - L)), e = n * n, de = (e - 1) * (e + 2) / 3;
  // Einstein and Smoluchowski, with 1.15 for the long shape of the molecule
  const sc = (l: number): number => 1.15 * 8 * Math.PI ** 3 / 3 / l ** 4 * de * de * KB * T * soft;
  return { T, p, rho, sound: v * Math.sqrt(-cp / cv * pv / M), cp: cp / M, gamma: cp / cv, visc, cond, bend: n - 1, scatter: [sc(620e-9), sc(550e-9), sc(465e-9)], soft, swell: pt * soft };
}
/** Share of loudness (amplitude) lost, 1/m, at a pitch. Friction and heat flow (Stokes, Kirchhoff) and the slow filling of the vibrations.
 *  The wait of the vibrations at 1 kg/m3 is 2.5e-6 s at 483 K, dry (from about 7e-6 s at 300 K and 1 bar, Landau and Teller's slope; PRIOR). Water would shorten it; this world has none. */
export function loss(q: Air, f: number): number {
  const w = 2 * Math.PI * f, old = w * w / (2 * q.rho * q.sound ** 3) * (4 / 3 * q.visc + (q.gamma - 1) * q.cond / q.cp), cv = vib(q.T), c0 = 2.5, tau = 2.5e-6 * Math.exp(42 * (q.T ** (-1 / 3) - 483 ** (-1 / 3))) / q.rho, x = w * tau;
  return old + Math.PI * cv / ((c0 + 1) * (c0 + cv)) * x / (1 + x * x) * f / q.sound;
}
/** Metres after which a pitch is down by 20 dB beyond its spreading. */
export const carries = (q: Air, f: number): number => 2.3026 / loss(q, f);
/** Air at depths below the plain, equal warmth throughout. */
export function column(T: number, p0: number, g: number, depth: number, n = 200): Air { let p = p0; for (let i = 0; i < n; i++) { const h = depth / n, k = density(T, p) * g; p += h * density(T, p + k * h / 2) * g; } return air(T, p); }
/** Heat taken from a hot face by the air's own rise, W/m2/K (turbulent, Nu = .13 Ra^1/3, PRIOR). */
export const rise = (q: Air, dT: number, g: number): number => 0.13 * q.cond * (g * q.swell * Math.abs(dT) * q.rho ** 2 * q.cp / (q.visc * q.cond)) ** (1 / 3);
/** Turn of a level ray, rad per metre, where warmth changes by dT over h metres. */
export const curve = (q: Air, dT: number, h: number): number => q.bend * q.swell * dT / h;
/** Speed at which a grain sinks, m/s, by Schiller and Naumann's drag (PRIOR). */
export function sinks(q: Air, r: number, dense: number, g: number): number { let v = 2 / 9 * (dense - q.rho) * g * r * r / q.visc; for (let i = 0; i < 60; i++) { const re = 2 * r * v * q.rho / q.visc, k = 2 / 9 * (dense - q.rho) * g * r * r / q.visc / (1 + 0.15 * re ** 0.687); v = Math.sqrt(v * k); } return v; }
