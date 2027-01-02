import { orbitalPeriodS } from '../../core/physics/orbits/period';
import type { System, World } from '../worlds/system';
import { meet, transfer, type Ask, type Route } from './transfer';
import { clamp, cross, len, PI, unit, type Vector3 } from '../../core/math/vec';

export interface Manner { readonly name: string; readonly watchS: number; readonly ofHalfTurn: readonly [least: number, most: number]; readonly waits: boolean }
export const MANNERS: readonly Manner[] = [
  { name: 'Direct', watchS: 20, ofHalfTurn: [.35, .75], waits: false }, { name: 'Scenic', watchS: 60, ofHalfTurn: [.8, 1.35], waits: false },
  { name: 'Slow', watchS: 45, ofHalfTurn: [1.35, 2.1], waits: false }, { name: 'Hohmann', watchS: 40, ofHalfTurn: [.85, 1.15], waits: true },
];
const outermost = (w: World) => Math.min(w.reach, w.radius * 4e3) * .2;
export const orbitNear = (sys: System, id: string, radiusM: number): number => clamp(radiusM, sys.clear(id) * 1.05, Math.max(sys.clear(id) * 1.06, outermost(sys.get(id))));
export const arrivalOrbit = (sys: System, id: string): number => { const w = sys.get(id); return orbitNear(sys, id, w.rings?.length ? w.rings[w.rings.length - 1]!.outer * 1.15 : w.radius * 2.6); };

export interface Chosen { readonly r: Route; readonly wait: number; readonly lead: number; readonly leave: number; leaving(at: number): Route | null }
// source: OURS, a world beside the way, as a moon is between two planets, is left through the reach of the world it goes round
const between = (sys: System, ask: Ask) => transfer(sys, ask) ?? meet(sys, ask);
export function choose(sys: System, from: string, q: number, to: string, Q: number, manner: Manner, start = 0, leavesPole: Vector3 = sys.get(from).pole): Chosen | null {
  const top = sys.common(from, to), A = sys.get(from), B = sys.get(to), mu = sys.get(top).mu;
  const far = (id: string, own: number) => id === top ? own : len(sys.from(top, id, start).r), r = [far(from, q), far(to, Q)] as const, half = orbitalPeriodS((r[0] + r[1]) / 2, mu) / 2;
  const rate = (id: string, own: number) => Math.sqrt(mu / far(id, own) ** 3), again = from === top || to === top ? 0 : Math.min(half * 12, 2 * PI / Math.max(1e-30, Math.abs(rate(from, q) - rate(to, Q))));
  const one = sys.from(top, from === top ? to : from, start), n = cross(one.r, one.v), pole = len(n) > 0 ? unit(n) : A.pole, lead = .12 * orbitalPeriodS(q, A.mu), [a, b] = manner.ofHalfTurn;
  let best: Chosen | null = null;
  for (let w = 0; w < (manner.waits && again ? 12 : 1); w++) for (let i = 0; i < 6; i++) {
    const wait = manner.waits ? again * w / 12 : 0, T = half * (a + (b - a) * i / 5), leave = start + lead + wait;
    const leaving = (at: number) => between(sys, { from: { world: from, q, pole: leavesPole }, to: { world: to, q: Q, pole: B.pole }, leave: at, arrive: at + T, pole }), way = leaving(leave);
    if (way && Number.isFinite(way.dv) && way.miss < 1e4 && (!best || way.dv < best.r.dv)) best = { r: way, wait, lead, leave, leaving };
  }
  return best;
}
