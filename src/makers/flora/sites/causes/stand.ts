/** makers/made/old/living-places/stand.ts, as it was, without its survey. */
// A wood put together from its causes. Mothers scatter young in clumps; the larger tree takes the light and the smaller gives way as its kind bears shade; old trees fall and leave gaps
// that fill again with light-loving kinds; what fell lies there. Every stem asks for the waterline at its own foot.
import { hash4 } from '../../../land/noise';
import { TAU, mix, sat, smooth } from '../../kit';
import { TREES } from '../../trees/all';
import type { Species } from '../../old/grow';
import type { Site, Spot } from '../site';
import type { Stem } from '../wood';
import { type Cause, canopy, closure, dead, reach } from './cause';
import { type Gap, type Wanted, clumps, even, gaps, inside } from './points';

export interface Land extends Site { cause: Cause; /** Metres from the waterline, dry side positive; left out where there is no water. */ bank?: (x: number, y: number) => number; /** How far out from the line a kind may stand, m. */ }
/** Kinds that bear standing water, and how deep, m. All others stop above the flood line. A need of the kind, not of the place. */
export const WADES: Record<string, number> = { mangrove: 1.3, 'swamp-cypress': 1.0, willow: 0.05, alder: 0.05 };
export interface Kind { name: string; /** share of the canopy */ share: number }
export interface Recipe { standingOnly?: boolean; kinds: Kind[]; /** Kinds that come first where light falls in. */ first?: Kind[]; bushes?: Kind[]; /** Young trees and bushes a hectare; left out: from the light. */ young?: number; brush?: number; /** Trees keep to where this is 1. */ where?: (x: number, y: number) => number; /** Clumps of kids to a mother. */ kids?: number }
export interface Fallen { x: number; y: number; z: number; /** along the trunk */ turn: number; S: Species; /** radius at the foot and length, m */ r: number; L: number; /** 0 fresh .. 1 almost soil */ rot: number; /** lifted root plate at the foot */ plate: boolean; id: number }
export interface Wood { stems: Stem[]; fallen: Fallen[]; gaps: Gap[]; light: (x: number, y: number) => number }
const bell = (x: number) => Math.exp(-0.5 * x * x), U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;
/** What a tree needs of its place, each met from 0 to 1. */
export const TREE_NEEDS = {
  warmth: (S: Species, p: Spot): number => bell((p.T - S.niche.T) / S.niche.dT),
  water: (S: Species, p: Spot): number => bell((p.wet - S.niche.wet) / S.niche.dw),
  slope: (_: Species, p: Spot): number => smooth(1.25, 0.55, Math.hypot(p.gx, p.gy)),
  soil: (_: Species, p: Spot): number => smooth(0.02, 0.25, p.soil),
} as const;
export const fits = (S: Species, p: Spot): number => TREE_NEEDS.warmth(S, p) * TREE_NEEDS.water(S, p) * TREE_NEEDS.slope(S, p) * TREE_NEEDS.soil(S, p);
/** How near to the waterline a kind may stand, m; below 0: in the water. `u`: its own chance. */
export const nearestM = (name: string, u = 0.5): number => { const w = WADES[name] ?? 0; return w > 0.5 ? -25 : w ? 0.8 + 2 * u : 2.2 + 3.5 * u; };
/** How much a tree takes the room of another whose crown reaches into its own by the share `q`, and the chance that one stays under all that press on it. */
export const pressOf = (q: number, own: Pick<Stem, 'S' | 'age'>, other: Pick<Stem, 'S' | 'age'>): number => q * Math.min(1.5, other.S.H * other.age ** 0.5 / (own.S.H * own.age ** 0.5));
export const stays = (press: number, S: Species): number => Math.exp(-press * press * 0.85 * (1.25 - S.niche.shade));
/** May this kind stand here? By its own foot, never by a cell's mean. Under flood reach only kinds that wade. */
export function stands(L: Land, S: Species, p: Spot, x: number, y: number, u = 0.5): boolean { const w = WADES[S.name] ?? 0; if (L.water !== undefined && p.z < L.water + (w ? -w : 0.35 + 0.35 * u)) return false; if (L.bank) { const b = L.bank(x, y); if (b < nearestM(S.name, u)) return false; } return true; }
class Near<T extends { x: number; y: number }> { g = new Map<number, T[]>(); c: number; constructor(c: number) { this.c = c; } k(i: number, j: number) { return i * 73856093 ^ j * 19349663; } add(t: T) { const k = this.k(Math.floor(t.x / this.c), Math.floor(t.y / this.c)), l = this.g.get(k); if (l) l.push(t); else this.g.set(k, [t]); } each(x: number, y: number, r: number, f: (t: T) => void) { const a = Math.floor((x - r) / this.c), b = Math.floor((x + r) / this.c), c = Math.floor((y - r) / this.c), d = Math.floor((y + r) / this.c); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (const t of this.g.get(this.k(i, j)) ?? []) if (Math.abs(t.x - x) <= r && Math.abs(t.y - y) <= r) f(t); } }

export function wood(L: Land, o: Recipe, x0: number, y0: number, x1: number, y1: number, bushFits?: (x: number, y: number, id: number) => boolean, /** Where `land` may be above nothing, and how much at most. */ wanted?: Wanted): Wood {
  const c = L.cause, seed = L.seed, pad = 26, X0 = x0 - pad, Y0 = y0 - pad, X1 = x1 + pad, Y1 = y1 + pad, sp = (n: string) => TREES[n]!, total = o.kinds.reduce((a, k) => a + k.share, 0) || 1, out: Stem[] = [], fallen: Fallen[] = [], f0 = closure(c);
  const K = o.kinds.map(k => ({ S: sp(k.name), w: k.share / total })), main = K[0]?.S, hole = main ? [...gaps(seed + 5, canopy(c, main).gaps, X0, Y0, X1, Y1, (c.to ?? 20) * Math.PI / 180)] : [], holes = new Near<Gap>(40); hole.forEach(g => holes.add(g));
  const land = (x: number, y: number) => (o.where?.(x, y) ?? 1) * (L.land?.(x, y) ?? 1), gapAt = (x: number, y: number): { d: number; g: Gap | null } => { let d = -9, g: Gap | null = null; holes.each(x, y, 45, h => { const e = inside(h, x, y); if (e > d) { d = e; g = h; } }); return { d, g }; };
  const cells = new Near<Stem>(9), put = (s: Stem) => { cells.add(s); if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s); };
  const mk = (S: Species, p: Spot, x: number, y: number, id: number, age: number, crowd: number, bush: boolean): Stem => ({ x, y, z: p.z, S, age, crowd, side: [0, 0, 0], lean: 0, yaw: TAU * U(id, 1), id, R: S.R * Math.min(1.15, age ** 0.7) * (1 - 0.30 * crowd), bush, T: p.T, wet: p.wet });
  // 1. the canopy: mothers and their young, thinned by the light the larger ones take
  interface C { s: Stem; u: number } const cand: C[] = [];
  K.forEach(({ S, w }, q) => { const k = canopy(c, S), per = k.n * w * 1.8 / 1e4; if (per <= 0) return; for (const p of clumps(seed, 100 + q, per, o.kids ?? (S.niche.shade > 0.6 ? 7 : 4.5), reach(S), X0, Y0, X1, Y1, wanted)) { if (wanted && U(p.id, 2) > wanted.most(p.x, p.y)) continue; const v = land(p.x, p.y); if (v < 0.02 || U(p.id, 2) > v) continue; const a = L.at(p.x, p.y); if (U(p.id, 3) > Math.min(1, 1.35 * fits(S, a) ** 0.6) || !stands(L, S, a, p.x, p.y, U(p.id, 4))) continue; const g = gapAt(p.x, p.y); if (g.d > 0 && U(p.id, 5) > 0.06) continue; const u = U(p.id, 6), z = Math.sqrt(-2 * Math.log(1 - U(p.id, 7))) * Math.cos(TAU * u), age = Math.max(0.05, k.size * Math.exp(k.spread * z) * mix(0.55, 1, smooth(0.1, 0.7, v))); cand.push({ s: mk(S, a, p.x, p.y, p.id, Math.min(1.25, age), sat(f0 * 1.1 * v), false), u: U(p.id, 8) }); } });
  // an old wood holds trees of every age: under the first canopy stand those that bore the shade and wait
  const old = smooth(90, 280, c.age) * f0 * (c.burnt !== undefined ? 0 : 1); if (old > 0.02) { const sh = K.map(k => ({ ...k, v: k.w * (0.08 + k.S.niche.shade) })), t = sh.reduce((a, k) => a + k.v, 0); sh.forEach(({ S, v }, q) => { const per = 620 * old * v / t / 1e4 * (1 - 0.9 * (c.graze ?? 0)); /* eaten when small, so never there later */ for (const p of clumps(seed + 1, 200 + q, per, 8, reach(S) * 0.5, X0, Y0, X1, Y1, wanted)) { if (wanted && U(p.id, 2) > wanted.most(p.x, p.y)) continue; const g = land(p.x, p.y); if (g < 0.02 || U(p.id, 2) > g) continue; const a = L.at(p.x, p.y); if (U(p.id, 3) > Math.min(1, 1.35 * fits(S, a) ** 0.6) || !stands(L, S, a, p.x, p.y, U(p.id, 4)) || gapAt(p.x, p.y).d > 0) continue; const D = 0.09 - 0.16 * Math.log(1 - 0.97 * U(p.id, 6)), age = Math.min(0.62 * canopy(c, S).size, D / S.D); cand.push({ s: mk(S, a, p.x, p.y, p.id, Math.max(0.05, age), sat(0.5 * f0), false), u: U(p.id, 8) ** 0.5 }); } }); }
  cand.sort((a, b) => b.s.age * b.s.S.H - a.s.age * a.s.S.H || a.s.id - b.s.id); const cr = Math.max(4, ...cand.slice(0, 1).map(q => q.s.R * 2.2));
  for (const { s, u } of cand) { let press = 0, hard = false, lx = 0, ly = 0; cells.each(s.x, s.y, cr, t => { const d = Math.hypot(t.x - s.x, t.y - s.y), r = s.R + t.R, q = 1 - d / (0.95 * r); if (d < 0.6 * (s.S.D * s.age + t.S.D * t.age) + 0.35) hard = true; if (q > 0) { press += pressOf(q, s, t); lx += (s.x - t.x) / (d + 0.1) * q; ly += (s.y - t.y) / (d + 0.1) * q; } }); if (hard || u < 1 - stays(press, s.S)) continue; const l = Math.hypot(lx, ly); if (l > 0.05) { s.side = [lx / l, ly / l, 0]; s.lean = sat(l * 0.5); } s.crowd = sat(0.25 * s.crowd + 0.55 * press); s.R *= 1 - 0.14 * sat(press); put(s); }
  // 2. trees that died standing; what each gap's maker left; older trunks from gaps long closed
  if (main) { const D = dead(c, main), per = canopy(c, main), V = 0.785 * (main.D * per.size) ** 2 * main.H * Math.min(1, per.size ** 0.5) * 0.45, up = D.dead * D.standing / V, live = Math.max(1, per.n); if (c.burnt !== undefined) { for (let i = out.length - 1; i >= 0; i--) { const s = out[i]!; if (U(s.id, 11) < D.standing) { s.snag = true; continue; } out.splice(i, 1); fallen.push({ x: s.x, y: s.y, z: s.z, turn: (c.to ?? 20) * Math.PI / 180 + 2.2 * (U(s.id, 18) - 0.5), S: s.S, r: s.S.D * s.age / 2, L: s.S.H * Math.min(1, s.age ** 0.5) * 0.8, rot: sat(0.02 + D.rot * c.burnt * U(s.id, 17)), plate: U(s.id, 16) < 0.3, id: s.id }); } } else for (const s of out) if (U(s.id, 11) < Math.min(0.9, up / (live + up))) s.snag = true;
    if (!o.standingOnly) {
    const lying = (c.burnt !== undefined ? 0.05 : 1) * D.dead * (1 - D.standing) / V / 1e4 * 2.6, to = (c.to ?? 20) * Math.PI / 180; const one = (x: number, y: number, id: number, rot: number, turn: number, fresh: boolean) => { const v = land(x, y); if (v < 0.25 || L.bank && L.bank(x, y) < 0.5) return; const p = L.at(x, y); if (L.water !== undefined && p.z < L.water - 0.1) return; let t = U(id, 13) * total, S = main; for (const k of K) { t -= k.w * total; if (t <= 0) { S = k.S; break; } } const size = per.size * (0.45 + 0.75 * U(id, 14)), full = S.H * Math.min(1, size ** 0.5); fallen.push({ x, y, z: p.z, turn, S, r: Math.max(0.05, S.D * size * 0.5), L: full * mix(0.75, 0.3, rot) * (0.6 + 0.4 * U(id, 15)), rot, plate: fresh && U(id, 16) < 0.6, id }); };
    let made = 0; for (const g of hole) if (g.x > x0 - 5 && g.x < x1 + 5 && g.y > y0 - 5 && g.y < y1 + 5) { one(g.x, g.y, g.id, sat(g.age * D.rot * 0.9 + 0.05), g.turn + 0.15, true); made++; } const more = Math.max(0, lying - made / ((x1 - x0) * (y1 - y0))); if (more > 1e-7) for (const p of even(seed + 6, 9101, more, x0, y0, x1, y1)) one(p.x, p.y, p.id, sat(0.15 + 0.85 * U(p.id, 17)), to + (U(p.id, 18) < 0.6 ? 1.1 * (U(p.id, 19) - 0.5) : TAU * U(p.id, 20)), false); } }
  // 3. light on the ground, 1 open .. 0 dark: what the crowns above let through
  const over = new Near<Stem>(9);
  const rmax = out.reduce((m, s) => Math.max(m, s.R), 3);
  let ready = false;
  function light(x: number, y: number): number {
    if (!ready) {
      out.forEach(s => over.add(s));
      cells.g.forEach(l => l.forEach(s => { if (s.x < x0 || s.x >= x1 || s.y < y0 || s.y >= y1) over.add(s); }));
      ready = true;
    }
    let k = 0; over.each(x, y, rmax, t => { const d = Math.hypot(t.x - x, t.y - y) / (t.R + 0.01); if (d < 1) k += (t.snag ? 0.25 : 1) * 0.42 * t.S.lai * smooth(1, 0.45, d) * (t.bush ? 0.5 : 1) * 0.62; }); return Math.exp(-k); }
  // 4. young trees where light or patience lets them live: in gaps the light-lovers, elsewhere children of the shade-bearers; browsed off where animals feed
  const eat = 1 - 0.85 * (c.graze ?? 0), youngs = [...K.map(k => ({ ...k, gap: false })), ...(o.first ?? []).map(k => ({ S: sp(k.name), w: k.share, gap: true }))]; youngs.forEach(({ S, w, gap }, q) => { const per = (o.young ?? 900 * f0) * w * eat / 1e4 * (gap ? 3 : 1); if (per <= 0) return; for (const p of clumps(seed + 2, 300 + q, per, 9, gap ? 5 : 3.5, x0, y0, x1, y1, wanted)) { if (wanted && U(p.id, 2) > wanted.most(p.x, p.y) * 1.2) continue; const v = land(p.x, p.y); if (U(p.id, 2) > v * 1.2) continue; const a = L.at(p.x, p.y); if (!stands(L, S, a, p.x, p.y, U(p.id, 4))) continue; const l = light(p.x, p.y), ok = S.niche.shade > 0.5 ? smooth(0.015, 0.12, l) * (0.35 + 0.65 * smooth(0.05, 0.4, l)) : smooth(0.22, 0.6, l); if (U(p.id, 3) > ok * Math.min(1, 1.3 * fits(S, a) ** 0.5)) continue; const g = gapAt(p.x, p.y), yrs = c.burnt !== undefined ? c.burnt * (0.5 + 0.5 * U(p.id, 9)) : g.d > 0 && g.g ? g.g.age : 4 + 22 * U(p.id, 9) ** 2, age = Math.max(0.02, 0.62 * (yrs * (0.10 + 0.35 * l) * (S.niche.shade < 0.2 ? 1.6 : 1) / S.H) ** 1.25 * (0.6 + 0.8 * U(p.id, 10))); let ok2 = U(p.id, 23) < Math.min(1, (0.115 / (S.D * age)) ** 1.605); /* young crowds thin as they thicken, by the same law as the canopy */ over.each(p.x, p.y, 1.2, t => { if (Math.hypot(t.x - p.x, t.y - p.y) < 0.35 + t.S.D * t.age) ok2 = false; }); if (ok2) out.push(mk(S, a, p.x, p.y, p.id, Math.min(0.55, age), sat(1 - l), false)); } });
  // 5. bushes: thickest at edges and in gaps, in thickets that spread by root
  (o.bushes ?? []).forEach((k, q) => { const S = sp(k.name), per = (o.brush ?? 260) * k.share / 1e4; if (!per) return; for (const p of clumps(seed + 3, 400 + q, per, 6, S.R * 2.4, x0, y0, x1, y1, wanted)) { if (bushFits && !bushFits(p.x, p.y, p.id)) continue; const a = L.at(p.x, p.y); if (!stands(L, S, a, p.x, p.y, 0)) continue; const l = light(p.x, p.y), v = land(p.x, p.y); if (U(p.id, 3) > Math.min(1, 1.4 * fits(S, a) ** 0.5) * mix(smooth(0.1, 0.55, l), smooth(0.02, 0.2, l), S.niche.shade) * mix(1, 0.35, sat(1.4 * (v - 0.6)) * (1 - S.niche.shade) * f0) * (k.name === 'sage' || k.name === 'creosote' ? 1 : eat)) continue; let ok = true; over.each(p.x, p.y, 1.5, t => { if (Math.hypot(t.x - p.x, t.y - p.y) < 0.3 + t.S.D * t.age * 0.8) ok = false; }); if (ok) out.push(mk(S, a, p.x, p.y, p.id, 0.25 + 0.95 * U(p.id, 12) ** 0.8, 0, true)); } });
  return { stems: out, fallen, gaps: hole, light };
}
