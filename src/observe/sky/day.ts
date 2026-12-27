/** The day over a place on a world of a star system: from one midnight to the next, sunrise, sunset and eclipses, and when each comes next. */
import type { Lamp, Sky } from '../ours';
import { apart } from '../ours';

/** Seconds from the sky's own moment. */
export interface Eclipse { from: number; most: number; to: number; /** What stands before the sun. */ by: string; /** Share of the sun's width that is covered at most, 0 to 1. */ deep: number }
export interface Day { from: number; to: number; /** Height of the sun, degrees, evenly over the day. */ sun: number[]; rise?: number; set?: number; eclipses: Eclipse[] }

/** The sun that lights the place most: with two of them the other one is not told. */
export function mainSun(sky: Sky): string | null { const suns = sky.lamps(0).filter(l => l.sun); return suns.length ? suns.reduce((a, b) => b.v < a.v ? b : a).id : null; }
const find = (l: Lamp[], id: string) => l.find(x => x.id === id)!;
export const sunAt = (sky: Sky, id: string, t: number) => find(sky.lamps(t), id).altDeg;
/** Where f crosses zero between a and b. */
function cross(f: (t: number) => number, a: number, b: number) { const up = f(b) > f(a); for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (f(m) > 0 === up) b = m; else a = m; } return (a + b) / 2; }
function lowest(f: (t: number) => number, a: number, b: number) { for (let i = 0; i < 40; i++) { const p = a + (b - a) * .382, q = a + (b - a) * .618; if (f(p) < f(q)) b = q; else a = p; } return (a + b) / 2; }

/** The midnights round now. Null where the sun does not go round: one face held to it, or no turning. */
export function day(sky: Sky, sun: string, points = 72): Day | null {
  const turn = Math.abs(sky.sys.get(sky.spot.world).day ?? 0); if (!turn || !Number.isFinite(turn)) return null;
  const alt = (t: number) => sunAt(sky, sun, t), n = 48, step = turn / n, at = Array.from({ length: 5 * n + 1 }, (_, i) => (i - 2.5 * n) * step), h = at.map(alt), low: number[] = [];
  if (Math.max(...h) - Math.min(...h) < .5) return null;
  for (let i = 1; i < h.length - 1; i++) if (h[i]! < h[i - 1]! && h[i]! <= h[i + 1]!) low.push(lowest(alt, at[i - 1]!, at[i + 1]!));
  const to = low.find(t => t > 0), from = low.filter(t => t <= 0).at(-1); if (from === undefined || to === undefined) return null;
  const span = to - from, list = Array.from({ length: points + 1 }, (_, i) => alt(from + span * i / points)), time = (i: number) => from + span * i / points; let rise: number | undefined, set: number | undefined;
  for (let i = 1; i <= points; i++) { if (list[i - 1]! < 0 && list[i]! >= 0) rise ??= cross(alt, time(i - 1), time(i)); else if (list[i - 1]! >= 0 && list[i]! < 0) set = cross(alt, time(i - 1), time(i)); }
  return { from, to, sun: list, ...rise === undefined ? {} : { rise }, ...set === undefined ? {} : { set }, eclipses: [...eclipses(sky, sun, from, to)].filter((e): e is Eclipse => !!e) };
}
/** The next time that the sun comes up or goes down after now. */
export function next(sky: Sky, sun: string, up: boolean, days = 3): number | null {
  const turn = Math.abs(sky.sys.get(sky.spot.world).day ?? 0), alt = (t: number) => sunAt(sky, sun, t); if (!turn || !Number.isFinite(turn)) return null;
  for (let i = 1, was = alt(0); i <= days * 48; i++) { const now = alt(i * turn / 48); if (up ? was < 0 && now >= 0 : was >= 0 && now < 0) return cross(alt, (i - 1) * turn / 48, i * turn / 48); was = now; }
  return null;
}
/** Every eclipse seen from the place between two times, in order; null now and then, so that a search can rest. */
export function* eclipses(sky: Sky, sun: string, from: number, to: number): Generator<Eclipse | null> {
  const { world } = sky.spot, turn = Math.abs(sky.sys.get(world).day ?? 0) || 86400;
  /** Degrees between the edges of the two: under zero one covers the other. */
  const gap = (l: Lamp[], id: string) => { const s = find(l, sun), b = find(l, id); return apart(s, b) - (s.wide + b.wide) / 2; }, one = (id: string) => (t: number) => gap(sky.lamps(t), id);
  const start = sky.lamps(from), wide = start.filter(l => !l.sun && l.wide > .02), step = Math.min(turn / 48, 7200); if (!wide.length) return;
  const was = new Map(wide.map(l => [l.id, [Infinity, gap(start, l.id)] as [number, number]]));
  for (let t = from + step, k = 0; t <= to + step; t += step, k++) {
    const l = sky.lamps(t);
    for (const b of wide) {
      const w = was.get(b.id)!, g = gap(l, b.id);
      // The gap was least a step ago, and small enough that it may have closed in between.
      if (w[1] < w[0] && w[1] <= g && w[1] < Math.max(w[0] === Infinity ? 0 : w[0] - w[1], g - w[1]) + .05) {
        const f = one(b.id), most = lowest(f, t - 2 * step, t), deep = f(most);
        if (deep < 0 && most >= from && most <= to) {
          const seen = sky.lamps(most), s = find(seen, sun), before = distance(sky, b.id, most) < distance(sky, sun, most);
          if (before && s.altDeg > -s.wide / 2) { let a = most, z = most; for (let i = 0; i < 400 && f(a - step / 4) < 0; i++) a -= step / 4; for (let i = 0; i < 400 && f(z + step / 4) < 0; i++) z += step / 4; yield { from: cross(f, a - step / 4, a), most, to: cross(f, z, z + step / 4), by: b.id, deep: Math.min(1, -deep / Math.min(s.wide, find(seen, b.id).wide)) }; }
        }
      }
      was.set(b.id, [w[1], g]);
    }
    if (k % 8 === 7) yield null;
  }
}
const distance = (sky: Sky, id: string, t: number) => { const r = sky.sys.from(sky.spot.world, id, t).r; return Math.hypot(r[0], r[1], r[2]); };
