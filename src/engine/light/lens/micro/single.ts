/** One point lens before one star. Ported line by line from the microlensing study's single.py and units.py (docs/ports/port-lensing.md). Angles in Einstein radii; exact unless marked. */
export const AU_KM = 1.495978707e8, RG_AU = 1.476625038 / AU_KM, MAS = Math.PI / 180 / 3600e3;
/** Einstein radius, mas, and its size at the lens, AU: mass in suns, distances in kpc. */
export function einstein(m: number, lens: number, source: number): { mas: number; au: number } { const t = Math.sqrt(4 * RG_AU / MAS * m * Math.max(1 / lens - 1 / source, 0)); return { mas: t, au: t * lens }; }
/** How much brighter a point is, `u` from the line through the lens. */
export const brighter = (u: number) => (u * u + 2) / (u * Math.sqrt(u * u + 4));
/** The same less 1, without loss of digits far out. */
export const excess = (u: number) => { const s = u * Math.sqrt(u * u + 4); return 4 / (s * (u * u + 2 + s)); };
/** Both images along the line from the lens to the source, and their light. */
export const images = (u: number) => { const s = Math.sqrt(u * u + 4), e = excess(u) / 2; return { at: [(u + s) / 2, -2 / (u + s)] as const, light: [1 + e, e] as const }; };
export const centroid = (u: number) => u / (u * u + 2);
const RULES = new Map<number, [number[], number[]]>();
/** Gauss's rule of n points on -1 to 1. */
export function gauss(n: number): [x: number[], w: number[]] {
  let r = RULES.get(n); if (r) return r; const xs: number[] = [], ws: number[] = [];
  for (let i = 0; i < n; i++) { let x = -Math.cos(Math.PI * (i + .75) / (n + .5)), d = 1; for (let k = 0; k < 100; k++) { let a = 1, b = x; for (let j = 2; j <= n; j++) [a, b] = [b, ((2 * j - 1) * x * b - (j - 1) * a) / j]; d = n * (x * b - a) / (x * x - 1); const s = b / d; x -= s; if (Math.abs(s) < 1e-16) break; } xs.push(x); ws.push(2 / ((1 - x * x) * d * d)); }
  RULES.set(n, r = [xs, ws]); return r;
}
/** An even disc of radius rho: the way outward is closed, round the lens it is summed. */
export function evenDisc(u: number, rho: number, n = 400): number {
  const G = (x: number) => x * Math.sqrt(x * x + 4) / 2, [x, w] = gauss(n); let s = 0;
  if (u < rho) { for (let i = 0; i < n; i++) { const a = Math.PI * (x[i]! + 1) / 2; s += w[i]! * G(Math.max(u * Math.cos(a) + Math.sqrt(Math.max(rho * rho - (u * Math.sin(a)) ** 2, 0)), 0)); } return s * Math.PI / (Math.PI * rho * rho); }
  const q = Math.min(rho / Math.max(u, 1e-300), 1);
  for (let i = 0; i < n; i++) { const a = Math.PI / 2 * x[i]!, sa = q * Math.sin(a), ca = Math.sqrt(1 - sa * sa), h = rho * Math.cos(a); s += w[i]! * (G(u * ca + h) - G(Math.max(u * ca - h, 0))) * h / Math.max(u * ca, 1e-300); }
  return s * Math.PI / 2 / (Math.PI * rho * rho);
}
/** A star darker toward its edge, S = 1 - gamma (1 - 1.5 mu): even discs stacked in mu. */
export function limbDisc(u: number, rho: number, gamma: number, n = 24, m = 200): number {
  const [x, w] = gauss(n); let s = 0; for (let i = 0; i < n; i++) { const y = (x[i]! + 1) / 2, mu = y * y, r = Math.sqrt(1 - mu * mu); s += w[i]! * y * r * r * evenDisc(u, rho * r, m); } return (1 - gamma) * evenDisc(u, rho, m) + 1.5 * gamma * s;
}
/** The least source distance at which a point has this light. */
const coreOf = (peak: number) => Math.sqrt(2 * (peak / Math.sqrt(Math.max(peak * peak - 1, 1e-300)) - 1));
/** What a picture uses: u softened by the star's size, so that the peak is right. Close, not exact. */
export function brighterSoft(u: number, rho = 0, gamma = 0): number { const c = rho > 0 ? coreOf(limbDisc(1e-9, rho, gamma)) : 0; return 1 + excess(Math.sqrt(u * u + c * c)); }
/** A straight pass: distance from the line at the time t, `u0` at `t0`, `te` for one Einstein radius. */
export const passing = (t: number, t0: number, u0: number, te: number) => Math.hypot((t - t0) / te, u0);
