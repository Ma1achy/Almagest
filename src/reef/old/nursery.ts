// The orders of the old maker's nursery (cloud/reef-life 38752a019, reef-life/nursery.ts): what a shape is asked with and how one is grown, word for word. His four threads and his shelf on disk are left out:
// a place only orders its shapes, and the engine's jobs grow and keep them (src/reef/reef.ts).
import { Mesh, Scene, UNIT, type V3 } from '../../alien/old/living-ground/kit.ts';
import { thin } from './thin.ts';
import { CORALS, type Colony, type Env, type State, colony } from './coral.ts';
import { SOFT } from './soft.ts';
import './weed.ts';
import { stuff, table } from '../../fauna/reef/stuff.ts';
import { type Swell, sway } from './surge.ts';
export interface Order { kind: string; seed: number; size: number; fine: number; env?: Env; state?: State; swell?: Swell; /** Phase of the swell 0..1 and depth, for what bends. */ phase?: number; z?: number }
/** Cells across a far form; nearer ones are used as grown. */
export const FAR = [0, 0, 0, 22, 10, 5];
/** His far forms of one shape came from the same near one, kept on his shelf; here the last is kept. */
let last: { key: string; t: Scene; c: Colony } | undefined;
const near = (o: Order): { t: Scene; c: Colony } => { const key = JSON.stringify(o); if (last?.key !== key) { const t = new Scene(); last = { key, t, c: growOne(t, o) }; } return last; };
export function growOne(sc: Scene, o: Order): Colony { if (FAR[o.fine]) { const { t, c } = near({ ...o, fine: 2 }), names = table(t).map(m => stuff(sc, m.name, () => m.s)), M = thin(t, c.parts, FAR[o.fine]!); M.m = M.m.map(x => names[x]!); return { ...c, parts: [{ mesh: sc.add(M), m: UNIT }], tris: M.nt }; } const c = CORALS[o.kind]; if (c) return colony(sc, c, o.seed, o.size, o.env, o.fine, o.state); const s = SOFT[o.kind]!, limp = s.limp ?? 0; return s.make(sc, o.seed, o.size, o.fine, limp && o.swell ? sway({ ...o.swell, drift: o.swell.drift }, [-(o.phase ?? 0) * 60 * Math.cos(o.swell.to), 0, o.z ?? -6] as V3, o.size * 0.8, limp, 0) : p => p); }
/** What was ordered in a scene, by the empty mesh that stands for it. */
export const ordered = new WeakMap<Scene, Map<number, Order>>();
export const raise = (all: Order[]): number => new Set(all.map(o => JSON.stringify(o))).size;
export function fetchOne(sc: Scene, o: Order): Colony { let m = ordered.get(sc); if (!m) ordered.set(sc, m = new Map()); const i = sc.add(new Mesh()); m.set(i, o); return { parts: [{ mesh: i, m: UNIT }], r: 0, h: 0, tris: 0, kind: o.kind }; }
