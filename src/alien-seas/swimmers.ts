/** Those that swim in a sea, as things of the engine: the shapes of a stroke as one that beats, each animal with a joint of its own, its lamps with it (swim.ts has where it is). */
import { type Copy, type Laid, shapesOf } from '../craft/laid/kind';
import type { LaidScene, V3 } from '../craft/laid/scene';
import type { Lamp } from '../engine/surface/lamps';
import { turned } from '../engine/joints';
import type { Moment } from '../universe/clock';
import type { SeaPlace } from './places';
import { dressed, SUN, seaScene, tintOf } from './seas';
import { comeOf, type Mover, type Pose, poseOf, spotOf, STAGES, type Swarm, turnTo } from './swim';

export type SwimAsk = { swims: SeaPlace; beat?: number };
const strokes = new Map<string, LaidScene & { of: number[] }>();
/** The first shapes of all strokes, or those a share `beat` of a stroke later. */
export function strokeScene({ swims: name, beat = 0 }: SwimAsk): LaidScene & { of: number[] } {
  const key = `${name} ${beat}`, had = strokes.get(key); if (had) return had;
  const { life, swims } = seaScene(name), k = Math.round(beat * STAGES), wanted = [...new Set(swims.movers.map(m => m.first + k))].sort((a, b) => a - b), s = dressed({ ...life, meshes: wanted.map(i => life.meshes[i]!), copies: [], embers: [] }, new Set(wanted.keys()));
  const o = { ...s, of: s.of.map(i => wanted[i]! - k), copies: s.meshes.map((_, mesh) => ({ mesh, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], tint: [1, 1, 1] as V3 })) }; if (strokes.size >= 2 * STAGES) strokes.delete(strokes.keys().next().value!); strokes.set(key, o); return o;
}

/** Who swims in one thing, as plain numbers: groups, those who hunt them, and of each animal its group and number, and where the maker had it. `by`: from the maker's zero to the thing's. */
export interface Goes { swarms: readonly Swarm[]; /** For each group who hunts it, -1: nobody. */ hunted: readonly number[]; who: readonly { swarm: number; i: number; o: V3 }[]; lamps: readonly { joint: number; p: V3; r: number; i: V3 }[]; by: V3 }
export interface Swimmers { laid: Laid; goes: Goes; beatS: number; /** Holds them wherever they go. */ at: V3; reachM: number }
const TURNS = 16;
/** Those of a sea, in things of one shape and one group each; who goes alone is with others like it. */
export function swimmersOf(name: SeaPlace): Swimmers[] {
  const { life, swims } = seaScene(name), first = strokeScene({ swims: name }), shapes = shapesOf({ swims: name }, first, true), out: Swimmers[] = [], sorts = new Map<string, Mover[]>();
  for (const m of swims.movers) { const key = `${m.first}|${swims.swarms[m.swarm]!.role === 2 ? 'alone' : m.swarm}`; (sorts.get(key) ?? sorts.set(key, []).get(key)!).push(m); }
  for (const l of sorts.values()) {
    const at = [...new Set(l.map(m => m.swarm))], own = at.map(k => swims.swarms[k]!), hunters = own.map(g => g.role ? undefined : swims.swarms.find(q => q.hunt && q.seed === g.seed)), all = [...own, ...hunters.filter(h => h !== undefined)], hunted = own.map((_, k) => hunters[k] ? all.indexOf(hunters[k]) : -1), pace = own[0]!.beats / TURNS;
    const who = l.map(m => ({ swarm: at.indexOf(m.swarm), i: m.i, o: [m.m[3]!, m.m[7]!, m.m[11]!] as V3 })), copies = l.map((m, joint): Copy => { const g = swims.swarms[m.swarm]!, r = [...m.m]; r[3] = r[7] = r[11] = 0; return { m: r, tint: tintOf(m.tone, m.glow, m.id), joint, beat: m.ph, beats: Math.max(1, Math.round(g.beats / m.size / pace)) }; });
    // Its round, and all it does about it.
    const box = own.map(g => { const r = 1 / g.bend, big = g.count > 3 ? 1.25 * 0.85 * g.len * Math.cbrt(3 * g.count / (4 * Math.PI)) * 2.6 : 3.1 * g.len, c: V3 = [g.at[0] - r * Math.sin(g.head), g.at[1] + r * Math.cos(g.head), g.at[2]]; return { c, r: Math.abs(r) + big + 2 * g.len + 2 * g.heave + Math.max(...g.lift) + (g.hunt ? 1.2 * g.hunt.reach : 0) + (hunters.some(Boolean) ? 2 * g.len + 2 : 0) }; });
    const mid = [0, 1, 2].map(k => (Math.min(...box.map(b => b.c[k]! - b.r)) + Math.max(...box.map(b => b.c[k]! + b.r))) / 2) as unknown as V3, reachM = Math.max(...box.map(b => b.r + Math.hypot(b.c[0] - mid[0], b.c[1] - mid[1], b.c[2] - mid[2])));
    const lamps = l.flatMap((m, joint) => m.lamps.map(e => { const s = [0, 4, 8].map(r => m.m[r]! * e.p[0] + m.m[r + 1]! * e.p[1] + m.m[r + 2]! * e.p[2]) as unknown as V3; return { joint, p: s, r: e.r, i: e.i.map(v => v * SUN * life.light) as unknown as V3 }; }));
    first.of.forEach((k, mesh) => { if (k !== l[0]!.first) return; const n = shapes.findIndex(s => (s.shape.of as unknown as { parts: { mesh: number }[] }).parts[0]!.mesh === mesh), { shape } = shapes[n]!; out.push({ laid: { shape: { ...shape, of: { ...shape.of as { ask: unknown; parts: { mesh: number }[] }, beats: STAGES }, half: shape.half.map(v => 1.15 * v + 0.02 * Math.max(...shape.half)) as unknown as V3 }, copies }, goes: { swarms: all, hunted, who, lamps: mesh === first.of.indexOf(k) ? lamps : [], by: [0, 0, 0] }, beatS: 1 / pace, at: mid, reachM }); });
  }
  return out;
}

interface Kept { spots: (ReturnType<typeof spotOf> | undefined)[]; rest: Pose[]; now?: { t: Moment; out: Float32Array } }
const kept = new WeakMap<Goes, Kept>(), ZERO = 0n as Moment;
function posesAt(g: Goes, t: Moment, spots: Kept['spots']): Pose[] {
  const come = g.swarms.map(s => comeOf(s, t)); return g.who.map(({ swarm, i }, k) => { const h = g.hunted[swarm]!; return poseOf(g.swarms[swarm]!, spots[k], i, come[swarm]!, h >= 0 ? { of: g.swarms[h]!, come: come[h]! } : undefined); });
}
/** Eight words for each animal (engine/joints.ts). The same moment is worked out once: shapes of two parts, shadows and lamps ask again. */
export function jointsOf(g: Goes, t: Moment): Float32Array {
  let k = kept.get(g); if (!k) { const spots = g.who.map(w => g.swarms[w.swarm]!.role ? undefined : spotOf(g.swarms[w.swarm]!, w.i)); kept.set(g, k = { spots, rest: posesAt(g, ZERO, spots) }); }
  if (k.now?.t === t) return k.now.out; const out = new Float32Array(8 * g.who.length);
  // What a last digit makes of the maker's place stays with it: at the clock's zero it is that place.
  posesAt(g, t, k.spots).forEach((p, n) => { const r = k.rest[n]!, o = g.who[n]!.o, q = turnTo(r, p); out.set(q, 8 * n); for (let c = 0; c < 3; c++) out[8 * n + 4 + c] = p.p[c]! + o[c]! - r.p[c]! + g.by[c]!; out[8 * n + 7] = 1; });
  k.now = { t, out }; return out;
}
export function lampsAt(g: Goes, t: Moment): Lamp[] {
  if (!g.lamps.length) return []; const j = jointsOf(g, t); return g.lamps.map(({ joint, p, r, i }) => { const o = 8 * joint, q = turned(p, [j[o]!, j[o + 1]!, j[o + 2]!, j[o + 3]!]); return { p: [q[0] + j[o + 4]!, q[1] + j[o + 5]!, q[2] + j[o + 6]!], r, i }; });
}
