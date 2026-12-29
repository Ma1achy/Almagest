// What can be worked out from a record. Constants SI. Each law names its source; OURS marks a rule of thumb made here, with the worlds it was set by.
import { PI, clamp, exp, ln, pow, sin } from './num';
import type { World } from './record';
export const G = 6.6743e-11, SB = 5.670374e-8, ME = 5.972e24, RE = 6.371e6, MS = 1.989e30, RS = 6.957e8, AU = 1.496e11, KB = 1.380649e-23, AMU = 1.66054e-27, SUN = 1361;
const cbrt = (x: number) => pow(x, 1 / 3);
export const gravity = (m: number, r: number): number => G * m * ME / (r * RE * (r * RE));
export const density = (m: number, r: number): number => m * ME / (4 / 3 * PI * (r * RE) * (r * RE) * (r * RE));
/** Light at the top of the air over Earth's. A companion's distance counts from the first star, which is far smaller than its own way to us, so it is used as it is. */
export const light = (w: World): number => w.stars.reduce((s, a) => s + a.lum / (a.far * a.far), 0);
/** Kepler: hours. */
export const round = (m: number, a: number): number => 2 * PI * Math.sqrt(a * a * a / (G * m)) / 3600;
export const year = (w: World): number => w.stars.length ? round(w.stars[0]!.mass * MS, w.stars[0]!.far * AU) / 24 : 0;
/** Heat shone down by a glowing host. */
export const hostHeat = (w: World): number => { const h = w.host; if (!h?.glow) return 0; const s = h.radius * RE / (h.far * 1e6), g2 = h.glow * h.glow; return SB * g2 * g2 * s * s / 4; };
/** Warmth without a greenhouse, K. */
export const bare = (w: World): number => { const f = light(w) * SUN * (1 - w.body.albedo) / 4 + w.body.inner + hostHeat(w) + 3e-6; return Math.sqrt(Math.sqrt(f / SB)); };
/** Grey greenhouse: T^4 = Tbare^4 (1 + 3/4 tau). What depth the stated warmth asks for. */
export const tauWanted = (w: World): number => { const q = (w.T + 273.15) / bare(w); return (q * q * q * q - 1) / 0.75; };
/** The most this air could give, OURS: 0.2 + 3.2 p^0.9 for heavy gases (Earth wants 0.8, Venus 145, Mars 0.1, Titan 1 and all are inside), and for hydrogen 0.06 p^2 up to 400, from pairs of molecules that meet. */
export const tauMost = (w: World): number => { const p = w.air.p, h = w.air.mix['H2'] ?? 0; return p < 1e-4 ? 0.1 : 0.2 + 3.2 * pow(p, 0.9) + Math.min(4e4, 0.06 * h * p * p); };
export const tauUsual = (p: number, h2 = 0): number => p < 1e-4 ? 0 : 0.84 * pow(p, 0.75) + Math.min(1e4, 0.02 * h2 * p * p);
export const MU: Record<string, number> = { H2: 2, He: 4, CH4: 16, NH3: 17, H2O: 18, Ne: 20, N2: 28, CO: 28, O2: 32, H2S: 34, Ar: 40, CO2: 44, SO2: 64, Cl2: 71, SiO: 44, Na: 23, S2: 64, Fe: 56, SF6: 146, C2H6: 30, Kr: 84 };
export const mu = (w: World): number => { let s = 0, n = 0; for (const [k, v] of Object.entries(w.air.mix)) { s += (MU[k] ?? 30) * v; n += v; } return n ? s / n : 29; };
/** Escape speed over the speed of the main gas at the top of the air; under 6 it leaks away within the age of a world (Jeans). Warmth up there, OURS: bare warmth and 740 K for each Earth's worth of light, a twentieth of that under carbon dioxide (set by Earth, Mars, Venus, Titan). */
export const grip = (w: World): number => { const main = Object.entries(w.air.mix).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'N2', T = Math.min(9000, bare(w) + 740 * light(w) * (main === 'CO2' ? 0.05 : 1)), ve = Math.sqrt(2 * G * w.body.mass * ME / (w.body.radius * RE)); return ve / Math.sqrt(3 * KB * T / ((MU[main] ?? 30) * AMU)); };
/** Span of the liquid, K. Rows as in other-life chem.ts, whose rule is used (Clausius and Clapeyron, constant heat); rows marked + are added here, numbers PRIOR. */
export const LIQUIDS: Record<string, { melt: number; boil: number; vap: number; critT: number; critP: number; tripleP?: number }> = {
  water: { melt: 273, boil: 373, vap: 40700, critT: 647, critP: 221 }, ammonia: { melt: 195, boil: 240, vap: 23300, critT: 405, critP: 113 }, methane: { melt: 91, boil: 112, vap: 8200, critT: 191, critP: 46 }, silicone: { melt: 223, boil: 760, vap: 75000, critT: 900, critP: 12 }, sulphur: { melt: 388, boil: 718, vap: 45000, critT: 1314, critP: 207 }, brine: { melt: 252, boil: 382, vap: 41000, critT: 670, critP: 250 },
  /*+*/ carbonic: { melt: 217, boil: 195, vap: 15300, critT: 304, critP: 74, tripleP: 5.2 }, /*+*/ nitrogen: { melt: 63, boil: 77, vap: 5570, critT: 126, critP: 34 }, /*+*/ acid: { melt: 283, boil: 610, vap: 56000, critT: 925, critP: 64 }, /*+*/ peroxide: { melt: 217, boil: 390, vap: 43000, critT: 680, critP: 220 }, /*+*/ 'ammonia-water': { melt: 176, boil: 300, vap: 30000, critT: 500, critP: 200 }, /*+*/ rock: { melt: 1400, boil: 3200, vap: 400000, critT: 6000, critP: 5000 }, /*+*/ soda: { melt: 770, boil: 1700, vap: 200000, critT: 3000, critP: 500 }, /*+*/ lead: { melt: 600, boil: 2022, vap: 179000, critT: 5000, critP: 1000 }, /*+*/ tar: { melt: 230, boil: 620, vap: 60000, critT: 800, critP: 15 }, /*+*/ hydrogen: { melt: 14, boil: 20.3, vap: 900, critT: 33, critP: 13 }, /*+*/ helium: { melt: 0, boil: 4.2, vap: 83, critT: 5.2, critP: 2.3 }, /*+*/ iron: { melt: 1811, boil: 3134, vap: 340000, critT: 9000, critP: 5000 } };
export function span(what: string, p: number): [number, number] | null { const s = LIQUIDS[what]; if (!s) return null; if (s.tripleP && p < s.tripleP) return null; const b = p <= 0 ? 0 : 1 / (1 / s.boil - 8.314 * ln(Math.max(1e-12, p)) / s.vap), top = p >= s.critP ? s.critT : Math.min(b > 0 ? b : s.critT, s.critT); return top > s.melt ? [s.melt, top] : null; }
/** Height of the sea's rise and fall on an open sea, m: 3/2 (m/M) (R/d)^3 R for each body, summed (Newton's equilibrium tide). A body to which one face is held raises none that moves, but for its uneven orbit. */
export function tide(w: World): number { const M = w.body.mass * ME, R = w.body.radius * RE, one = (m: number, d: number) => 1.5 * m / M * (R / d) * (R / d) * (R / d) * R; let h = 0; for (const s of w.stars) h += one(s.mass * MS, s.far * AU) * (w.body.locked && !w.host ? 3 * w.body.ecc : 1); for (const m of w.moons) h += one(m.mass * ME, m.far * 1e6); if (w.host) h += one(w.host.mass * ME, w.host.far * 1e6) * (w.body.locked ? 3 * w.body.ecc : 1); return h; }
/** Time for one face to be held to the mass it circles, thousand million years (Gladman and others 1996; Q 100, k2 0.3, from a 12 h day). */
export function lockTime(w: World): number { const M = w.body.mass * ME, R = w.body.radius * RE, big = w.host ? w.host.mass * ME : (w.stars[0]?.mass ?? 0) * MS, a = w.host ? w.host.far * 1e6 : (w.stars[0]?.far ?? 1e9) * AU; if (!big) return 1e9; const a3 = a * a * a, om = 2 * PI / 43200; return om * a3 * a3 * 0.4 * M * R * R * 100 / (3 * G * big * big * 0.3 * R * R * R * R * R) / 3.156e16; }
/** Roche limit and the safe half of the Hill sphere, thousand km, for a moon at its host. */
export function room(w: World): [number, number] { const h = w.host; if (!h) return [0, 1e9]; const roche = 2.44 * h.radius * RE * cbrt(density(h.mass, h.radius) / density(w.body.mass, w.body.radius)) / 1e6, s = w.stars[0]; return [roche, s ? 0.49 * s.far * AU * (1 - 0) * cbrt(h.mass * ME / (3 * s.mass * MS)) / 1e6 : 1e9]; }
/** Weight at the equator left over after spin, share. */
export const held = (w: World): number => { const om = 2 * PI / (w.body.day * 3600), g = gravity(w.body.mass, w.body.radius); return 1 - om * om * w.body.radius * RE / g; };
export const airDensity = (w: World): number => w.air.p * 1e5 * mu(w) * AMU / (KB * (w.T + 273.15));
/** Width in the sky, degrees. */
export const wide = (size: number, far: number): number => { const q = size / far; return q > 0.5 ? 60 * q : q * 57.2958 * (1 + q * q / 24); };
export interface Chem { id: string; from: number; best: number; to: number; low: number; high: number; quick: number; barrier: number }
/** Upkeep of living matter, W/kg: 0.25 at 310 K for a water and carbon mix of wood, leaf and beast (a forest of 30 kg/m2 at 288 K then spends 1.2 W/m2, as measured forests do), times the chemistry's speed and its slowing with cold (Arrhenius). OURS. */
export const upkeep = (c: Chem, T: number): number => 0.25 * c.quick * (c.barrier ? exp(clamp(-c.barrier / 8.617e-5 * (1 / T - 1 / c.best), -60, 3)) : 1);
/** What the world offers to that food, W/m2, or null where nobody can say. */
export function supply(w: World, feeds: string): number | null { const S = light(w) * SUN; switch (feeds) {
  case 'light': { const t = w.stars[0]?.teff ?? 5800; return S / 4 * 0.45 * 0.02 * clamp((t - 1500) / 3500, 0.12, 1); }
  case 'redox': return 0.02 * w.body.inner + 0.002 * light(w);
  case 'heat': return 0.05 * (w.body.inner + hostHeat(w)) + 0.01 * S;
  case 'wind': return 0.5 * airDensity(w) * w.wind * w.wind * w.wind * 0.02;
  case 'tide': return 0.05 * w.body.inner;
  default: return null; } }
/** Kardashev number, as in settlements people.ts. */
export const kardashev = (watts: number): number => (ln(Math.max(1, watts)) / 2.302585092994046 - 6) / 10;
export const sunWidth = (w: World): number => { const s = w.stars[0]; if (!s) return 0; const t = s.teff / 5772, r = Math.sqrt(s.lum) / (t * t); return wide(2 * r * RS, s.far * AU); };
export { sin };
