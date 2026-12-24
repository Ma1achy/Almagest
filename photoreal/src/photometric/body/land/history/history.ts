// The history of a face: a short ordered list of episodes, worked out from the world record alone. Later ones act on what earlier ones left.
import { type World, stands } from './world.ts'; import { type Cond, type Spot, conditions } from './conditions.ts'; import type { Stone } from './stone.ts'; import * as L from './laws.ts';
import { OPS, type Pal, type Process, fresh } from './operators.ts'; import { G, type Ground, bare } from './state.ts';
export interface Episode { process: Process; years: number; /** what was different about the world then */ then?: Partial<World> }
/** Rock lost a year by everything that acts here, m. */
export function wearRate(w: World, c: Cond, r: Stone, slope: number, sand = 0.2): { frost: number; heat: number; rot: number; wind: number; hits: number; sum: number } { const frost = L.frostRate(c.frost, c.damp, r.strength) * (0.4 + 3 * r.porous), heat = 0.03 * L.heatRate(c.dT, w.day, r.strength), k = c.liquid ? L.decay(c.T, c.runoff, w.liquid!) : 0, rot = c.liquid ? 6e-6 * k * (0.4 + r.react + 1.5 * r.porous) * (1 + 2 * slope) + 3e-5 * r.soluble * c.runoff * w.liquid!.solvent : 0, wind = 0.3 * L.windWear(c.flux, c.u, r.strength, c.blow) * (0.05 + sand) * (1 - 0.95 * w.life * L.clamp(c.moist * 2, 0, 1)), hits = c.column < 200 ? L.dustWear(1, w.hits) : 0; return { frost, heat, rot, wind, hits, sum: frost + heat + rot + wind + hits + 1e-13 }; }
/** How long a face has kept its skin: the time in which 0.3 m goes, no longer than the crust is old. */
export const bareYears = (w: World, sum: number, age = w.age): number => Math.min(age, 0.3 / sum);
export function historyOf(w: World, r: Stone, years: number, age = w.age): Episode[] {
  const h: Episode[] = []; if (r.melt) h.push({ process: 'cool', years: 1 });
  // a wetter past: rivers and salty ground water, long before the marks of today
  const now = w.liquid ? stands(w, w.T + Math.max(w.yT, w.dT)) && w.rain > 0 : false; if (w.liquid && !now && w.wetPast > 0 && age > 5e8) { const then: Partial<World> = { T: w.liquid.freeze + 9, dT: 6, yT: 12, p: Math.max(w.p, 1e5), rain: 0.5, life: 0 }, t = 2e5 * Math.min(1, w.wetPast * 20); h.push({ process: 'rot', years: t, then }, { process: 'run', years: t, then }, { process: 'settle', years: t, then }, { process: 'dry', years: 3e4, then: { ...then, rain: 0.05 } }); years = Math.min(age, Math.max(years, 1e8)); }
  // soil is older than the skin of a face: it lasts until some 3 m have gone, not 0.3
  // then what goes on now: slow and deep first, quick and shallow last
  for (const process of ['hits', 'rot', 'heat', 'frost', 'run', 'salts', 'settle', 'spring', 'wind', 'drift', 'dustfall', 'dry', 'grow', 'snow'] as Process[]) h.push({ process, years: process === 'rot' ? Math.min(age, 10 * years) : years }); return h;
}
/** Work the list through at one place. */
export function live(w: World, r: Stone, p: Spot, eps: readonly Episode[], pal: Pal, start?: Ground): Ground { const s = start ?? bare(); if (!start) fresh(s, r, pal); if (p.scree) s[G.cover] = p.scree; const now = conditions(w, p); let was: Partial<World> | undefined, W = w, c = now; for (const e of eps) { if (e.then !== was) { was = e.then; W = was ? { ...w, ...was } : w; c = was ? conditions(W, p) : now; } OPS[e.process](s, { w: W, c, p, r, pal, years: e.years }); } return s; }
