// Dense carbon dioxide as air: shared physical law in engine/sound/medium/dense-co2.ts, with vertical column, convection and grain settling.
import { ATM, carriesM as carries, denseCo2 as air, denseCo2Loss as loss, density, type DenseAir as Air } from '../../sound/medium/dense-co2';
export { ATM, type Air, air, carries, density, loss };

/** Air at depths below the plain, equal warmth throughout. */
export function column(T: number, p0: number, g: number, depth: number, n = 200): Air { let p = p0; for (let i = 0; i < n; i++) { const h = depth / n, k = density(T, p) * g; p += h * density(T, p + k * h / 2) * g; } return air(T, p); }
/** Heat taken from a hot face by the air's own rise, W/m2/K (turbulent, Nu = .13 Ra^1/3, PRIOR). */
export const rise = (q: Air, dT: number, g: number): number => 0.13 * q.cond * (g * q.swell * Math.abs(dT) * q.rho ** 2 * q.cp / (q.visc * q.cond)) ** (1 / 3);
/** Turn of a level ray, rad per metre, where warmth changes by dT over h metres. */
export const curve = (q: Air, dT: number, h: number): number => q.bend * q.swell * dT / h;
/** Speed at which a grain sinks, m/s, by Schiller and Naumann's drag (PRIOR). */
export function sinks(q: Air, r: number, dense: number, g: number): number { let v = 2 / 9 * (dense - q.rho) * g * r * r / q.visc; for (let i = 0; i < 60; i++) { const re = 2 * r * v * q.rho / q.visc, k = 2 / 9 * (dense - q.rho) * g * r * r / q.visc / (1 + 0.15 * re ** 0.687); v = Math.sqrt(v * k); } return v; }
