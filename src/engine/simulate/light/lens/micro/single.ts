import { kiloparsecM, lightSpeedMS, solarGravityM3S2 } from '../../../../../core/physics/constants';
import type { Kiloparsecs } from '../../../../../core/units';

export const MAS = Math.PI / 180 / 3600e3;
// source: Einstein ring angular radius and projected radius in the lens plane
export function einstein(massSun: number, lensKpc: Kiloparsecs, sourceKpc: Kiloparsecs): { mas: number; au: number } {
  const inverseDistancePerM = Math.max(1 / lensKpc - 1 / sourceKpc, 0) / kiloparsecM;
  const angleRad = Math.sqrt(4 * solarGravityM3S2 * massSun * inverseDistancePerM / (lightSpeedMS * lightSpeedMS));
  const angleMas = angleRad / MAS;
  return { mas: angleMas, au: angleMas * lensKpc };
}
export const brighter = (u: number) => (u * u + 2) / (u * Math.sqrt(u * u + 4));
export const excess = (u: number) => { const s = u * Math.sqrt(u * u + 4); return 4 / (s * (u * u + 2 + s)); };
export const images = (u: number) => { const s = Math.sqrt(u * u + 4), e = excess(u) / 2;
return { at: [(u + s) / 2, -2 / (u + s)] as const, light: [1 + e, e] as const }; };
export const centroid = (u: number) => u / (u * u + 2);
const RULES = new Map<number, [number[], number[]]>();
// source: Gauss quadrature on [−1, 1]
export function gauss(n: number): [x: number[], w: number[]] {
  let r = RULES.get(n); if (r) return r; const xs: number[] = [], ws: number[] = [];
  for (let i = 0; i < n; i++) {
    let x = -Math.cos(Math.PI * (i + .75) / (n + .5)), d = 1;
    for (let k = 0; k < 100; k++) {
      let a = 1, b = x;
      for (let j = 2; j <= n; j++) [a, b] = [b, ((2 * j - 1) * x * b - (j - 1) * a) / j];
      d = n * (x * b - a) / (x * x - 1);
      const s = b / d;
      x -= s;
      if (Math.abs(s) < 1e-16) break;
    }
    xs.push(x);
    ws.push(2 / ((1 - x * x) * d * d));
  }
  RULES.set(n, r = [xs, ws]); return r;
}
export function evenDisc(u: number, rho: number, n = 400): number {
  const G = (x: number) => x * Math.sqrt(x * x + 4) / 2, [x, w] = gauss(n); let s = 0;
  if (u < rho) {
    for (let i = 0; i < n; i++) { const a = Math.PI * (x[i]! + 1) / 2;
    s += w[i]! * G(Math.max(u * Math.cos(a) + Math.sqrt(Math.max(rho * rho - (u * Math.sin(a)) ** 2, 0)), 0)); }
    return s * Math.PI / (Math.PI * rho * rho);
  }
  const q = Math.min(rho / Math.max(u, 1e-300), 1);
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 * x[i]!, sa = q * Math.sin(a), ca = Math.sqrt(1 - sa * sa), h = rho * Math.cos(a);
    s += w[i]! * (G(u * ca + h) - G(Math.max(u * ca - h, 0))) * h / Math.max(u * ca, 1e-300);
  }
  return s * Math.PI / 2 / (Math.PI * rho * rho);
}
export function limbDisc(u: number, rho: number, gamma: number, n = 24, m = 200): number {
  const [x, w] = gauss(n);
  let s = 0;
  for (let i = 0; i < n; i++) { const y = (x[i]! + 1) / 2, mu = y * y, r = Math.sqrt(1 - mu * mu); s += w[i]! * y * r * r * evenDisc(u, rho * r, m); }
  return (1 - gamma) * evenDisc(u, rho, m) + 1.5 * gamma * s;
}
const coreOf = (peak: number) => Math.sqrt(2 * (peak / Math.sqrt(Math.max(peak * peak - 1, 1e-300)) - 1));
export function brighterSoft(u: number, rho = 0, gamma = 0): number { const c = rho > 0 ? coreOf(limbDisc(1e-9, rho, gamma)) : 0;
return 1 + excess(Math.sqrt(u * u + c * c)); }
export const passing = (t: number, t0: number, u0: number, te: number) => Math.hypot((t - t0) / te, u0);
