/** From a maker's scene to things of the engine: a run of a shape's triangles is one item, and each place where the shape stands is a piece of it. */
import { at as along, mean3 } from '../../engine/matter/table';
import type { Item, PieceGroup, Place } from '../../engine/kind';
import type { Fume } from '../../engine/surface/fume';
import type { Lamp } from '../../engine/surface/lamps';
import type { V3 } from '../../core/matter-types';
import type { Bands } from '../../engine/body/frame';
import { sunIn } from '../../engine/surface/sunlight';
import { firesIn, lampsIn } from './fire';
import { packNormal } from '../../engine/surface/ball';
import { TRIANGLE, type Murk, aboutScene, placesOf, runsOf, stuffOf, turnsOf, type Turning, type Line, type Placed, type Run, type Stuff } from './core';

/** Stuffs of a run at most, and triangles: what is larger is cut, so that near and far ends each have their own level. */
export const STUFFS = 24, EACH = 12000;
/** `sizeM`: the most its shape's own metres are stretched; `spanM`: across its box, on its own axes. */
export interface MadeThing { line: Line; run: Run; stuffs: readonly Stuff[]; dirtM: number; spanM: number; sizeM: number; reachM: number; /** It turns about an axis: so that what looked at the sun when it was built does so always, or by the clock. */ turns?: Turning; /** Fire, smoke and lamps of the whole scene: its first thing has them. */ fires?: readonly Fume[]; lamps?: readonly Lamp[]; /** Haze or water of the whole scene. */ murk?: Murk }
export interface Spot { axes: Placed['axes']; at: V3; seed: bigint }

const long = (v: V3) => Math.hypot(...v), mid = (r: Run): V3 => [0, 1, 2].map(i => (r.low[i]! + r.high[i]!) / 2) as unknown as V3;
const put = (s: Spot, p: V3): V3 => [0, 1, 2].map(i => s.axes[0][i]! * p[0] + s.axes[1][i]! * p[1] + s.axes[2][i]! * p[2] + s.at[i]!) as unknown as V3;
/** The place on the axis nearest to a point. */
const foot = (t: Turning, p: V3): number[] => { const k = [0, 1, 2].reduce((a, i) => a + (p[i]! - t.at[i]!) * t.axis[i]!, 0); return [0, 1, 2].map(i => t.at[i]! + k * t.axis[i]!); };
const MOST_PIECES = 60000, GROUPS = 96;

/** Those that stand together, in runs: cut in halves along the longest side of their box. */
function together(all: { s: Spot; at: V3 }[], most: number): { s: Spot; at: V3 }[][] {
  if (all.length <= most) return [all];
  const ends = [0, 1, 2].map(i => { let a = Infinity, b = -Infinity; for (const p of all) { a = Math.min(a, p.at[i]!); b = Math.max(b, p.at[i]!); } return b - a; }), k = ends.indexOf(Math.max(...ends)), sorted = [...all].sort((a, b) => a.at[k]! - b.at[k]!), h = sorted.length >> 1;
  return [...together(sorted.slice(0, h), most), ...together(sorted.slice(h), most)];
}

/** Number of the shape that no maker laid: a box round everything. Its triangles in the makers' words, from inside. */
export const ROUND = -1;
const BLACK: Stuff = { sent: [0, 0, 0, 0, 0, 0, 0, 0], front: 0, rough: 1, sizeM: 1, kelvin: 0, glow: 0, glowKelvin: 0, worn: 0, pattern: 0, metal: false, listed: false, sided: false, craft: false, wear: Array<number>(13).fill(0) };
export function roundWords(low: V3, high: V3): Uint32Array<ArrayBuffer> {
  const w = new Uint32Array(12 * TRIANGLE), f = new Float32Array(w.buffer);
  for (let face = 0; face < 6; face++) for (let half = 0; half < 2; half++) {
    const o = (2 * face + half) * TRIANGLE, k = face >> 1, far = face & 1, n = [0, 0, 0] as [number, number, number]; n[k] = far ? -1 : 1;
    (half ? [[0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [1, 1]]).forEach(([a, b], c) => { const q = [0, 0, 0]; q[k] = far; q[(k + 1) % 3] = a!; q[(k + 2) % 3] = b!; q.forEach((x, i) => { f[o + 3 * c + i] = x ? high[i]! : low[i]!; }); w[o + 9 + c] = packNormal(n); });
  }
  return w;
}
/** All of a scene as items whose origin and axes are the scene's own. `first`: number of the first. `only`: which shapes, all when left out. */
export function madeItems(line: Line, place: Place, first = 0, only: (shape: number) => boolean = () => true): Item<MadeThing, Spot>[] {
  const { dirtM, murk, eye } = aboutScene(line), stuffs = stuffOf(line), places = placesOf(line), turning = new Map(turnsOf(line).map(t => [places[t.place]!.shape, t])), by = new Map<number, Spot[]>(), out: Item<MadeThing, Spot>[] = [];
  for (const p of places) { const l = by.get(p.shape); if (l) l.push(p); else by.set(p.shape, [p]); }
  for (const run of runsOf(line, EACH)) {
    const spots = by.get(run.shape); if (!spots || !only(run.shape)) continue;
    const turns = turning.get(run.shape), m = mid(run), spanM = 2 * long([run.high[0] - m[0], run.high[1] - m[1], run.high[2] - m[2]]), stretch = (s: Spot) => Math.max(...s.axes.map(long)), all = spots.map(s => ({ s, at: put(s, m) }));
    for (const some of together(all, MOST_PIECES)) {
      const groups: PieceGroup[] = [], pieces: Spot[] = [];
      for (const g of together(some, Math.max(8, Math.ceil(some.length / GROUPS)))) {
        const at = [0, 1, 2].map(i => { let a = Infinity, b = -Infinity; for (const p of g) { a = Math.min(a, p.at[i]!); b = Math.max(b, p.at[i]!); } return (a + b) / 2; }) as unknown as V3;
        // A part that turns is held at every angle: a ball round its place on the axis.
        if (turns) foot(turns, at).forEach((x, i) => { (at as unknown as number[])[i] = x; });
        groups.push({ count: g.length, at, reachM: 1.0001 * Math.max(...g.map(p => long([p.at[0] - at[0], p.at[1] - at[1], p.at[2] - at[2]]) + stretch(p.s) * spanM / 2)) + 1e-3 }); pieces.push(...g.map(p => p.s));
      }
      out.push({ n: first + out.length, place, data: { line, run, stuffs: run.stuffs.map(i => stuffs[i]!), dirtM, spanM, sizeM: Math.max(...some.map(p => stretch(p.s))), reachM: Math.max(...groups.map(g => long(g.at as V3) + g.reachM)), ...turns && { turns }, ...murk && { murk } }, pieces, groups });
    }
  }
  if (murk?.sea && !first) {
    // The water beyond all that was built: a black box round the eye, as far as anything is seen, whose colour is the water before it.
    const r = 1.2 * murk.reachM, run: Run = { shape: ROUND, from: 0, to: 12, low: eye.map(x => x - r) as unknown as V3, high: eye.map(x => x + r) as unknown as V3, most: 0, stuffs: [0] }, spot: Spot = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at: [0, 0, 0], seed: 0n };
    out.push({ n: out.length, place, data: { line, run, stuffs: [BLACK], dirtM: 0, spanM: 2 * r * Math.sqrt(3), sizeM: 1, reachM: long(eye) + 2 * r, murk }, pieces: [spot], groups: [{ count: 1, at: eye, reachM: r * Math.sqrt(3) }] });
  }
  if (out[0] && !first) { const fires = firesIn(line), lamps = lampsIn(line); Object.assign(out[0].data, fires.length && { fires }, lamps.length && { lamps }); }
  return out;
}

/** The makers' wavelengths, um, and further colours their patterns mix in (skin.rs, both), in the order of src/makers/made/skin.wgsl. */
const KNOTS = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6];
export const DYES: readonly (readonly number[])[] = [
  [0.3, 0.55, 0.72, 0.85, 0.95, 1, 1, 1], [0.35, 0.60, 0.76, 0.88, 0.96, 1, 1, 1], [0.5, 0.55, 0.56, 0.56, 0.6, 0.6, 0.6, 0.3], [0.4, 0.62, 0.76, 0.86, 0.95, 1, 1, 1], [0.05, 0.09, 0.16, 0.19, 0.36, 0.38, 0.3, 0.05],
  [0.2, 0.35, 0.42, 0.44, 0.45, 0.4, 0.3, 0.2], [0.06, 0.06, 0.07, 0.24, 0.3, 0.1, 0.05, 0.03], [0.03, 0.04, 0.125, 0.11, 0.45, 0.25, 0.09, 0.03], [0.90, 0.93, 0.92, 0.90, 0.78, 0.09, 0.05, 0.01], [0.055, 0.085, 0.105, 0.122, 0.150, 0.24, 0.27, 0.05],
  [0.10, 0.20, 0.22, 0.235, 0.26, 0.3, 0.3, 0.1], [0.4, 0.62, 0.72, 0.8, 0.9, 1, 1, 1], [0.03, 0.035, 0.03, 0.11, 0.25, 0.12, 0.06, 0.03], [0.030, 0.034, 0.037, 0.041, 0.05, 0.07, 0.08, 0.06], [0.08, 0.15, 0.21, 0.29, 0.38, 0.4, 0.35, 0.08],
  [0.035, 0.045, 0.055, 0.072, 0.11, 0.18, 0.2, 0.07], [0.80, 0.85, 0.86, 0.85, 0.80, 0.25, 0.15, 0.04], [0.07, 0.12, 0.155, 0.19, 0.25, 0.3, 0.3, 0.06],
];
const colour = (bands: Bands, sent: readonly number[]) => [...mean3(bands, um => along(KNOTS, sent, um)), 0] as [number, number, number, number];
const each = <T>(n: number, f: (i: number) => [string, T][]): Record<string, T> => Object.fromEntries(Array.from({ length: n }, (_, i) => f(i)).flat());

/** The row: the box, then 24 words for each stuff (skin.wgsl reads them by their places), then the colours in the bands in use. */
export const ROW = {
  fixed: { low: 'vec3f', dirt: 'f32', high: 'vec3f', most: 'u32', pivot: 'vec3f', turns: 'u32', axis: 'vec3f', rest: 'vec3f', veil_up: 'vec3f', veil_top: 'f32', veil_reach: 'f32', veil_g: 'f32', veil_sea: 'u32', ...each(STUFFS, i => [[`a${i}`, 'u32' as const], [`b${i}`, 'vec3f' as const], ...['c', 'd', 'e', 'f', 'g'].map(k => [`${k}${i}`, 'vec4f'] as [string, 'vec4f'])]) },
  time: { way: 'f32' },
  band: { veil_scatter: 'vec4f', veil_loss: 'vec4f', veil_day: 'vec4f', veil_fade: 'vec4f', ...each(STUFFS, i => [[`r${i}`, 'vec4f' as const]]), ...each(DYES.length, i => [[`y${i}`, 'vec4f' as const]]) },
} as const;
export function fixedOf(t: MadeThing): Record<string, unknown> {
  return { low: t.run.low, high: t.run.high, dirt: t.dirtM, most: t.run.most, pivot: t.turns?.at ?? [0, 0, 0], turns: t.turns ? t.turns.perS ? 2 : 1 : 0, axis: t.turns?.axis ?? [1, 0, 0], rest: t.turns?.rest ?? [0, 1, 0], veil_up: t.murk?.up ?? [0, 0, 1], veil_top: Math.min(t.murk?.topM ?? 0, 1e9), veil_reach: t.murk?.reachM ?? 0, veil_g: t.murk?.g ?? 0, veil_sea: Number(!!t.murk?.sea), ...each<unknown>(STUFFS, i => {
    const s = t.stuffs[i], w = s?.wear ?? Array(13).fill(0) as number[];
    return [[`a${i}`, s ? s.pattern | Number(s.craft) << 6 | Number(s.metal) << 7 | Number(s.listed) << 8 | Number(s.sided) << 9 : 0], [`b${i}`, s ? [s.front, s.rough, s.sizeM] : [0, 1, 1]], [`c${i}`, s ? [s.kelvin, s.glow, s.glowKelvin, s.worn] : [0, 0, 0, 0]],
      [`d${i}`, [s?.sent[2] ?? 0, w[0], w[1], w[2]]], [`e${i}`, [w[3], w[4], w[5], w[6]]], [`f${i}`, [w[7], w[8], w[9], w[10]]], [`g${i}`, [w[11], w[12], 0, 0]]];
  }) };
}
/** The makers told haze and water in red, green and blue alone: past what is seen there is none. Their light: sunlight was 133 in each colour. */
function veiled(m: Murk | undefined, bands: Bands): Record<string, unknown> {
  const seen = !!m && mean3(bands, um => um)[1] < 0.8, by = (v: V3 | undefined, k: readonly number[] = [1, 1, 1]) => seen ? [...mean3(bands, um => along([0.465, 0.55, 0.61], [v![2], v![1], v![0]], um)).map((x, c) => x * k[c]!), 0] : [0, 0, 0, 0];
  return { veil_scatter: by(m?.scatter), veil_loss: by(m?.loss), veil_day: by(m?.day, seen ? sunIn(bands).map(x => x / 133) : undefined), veil_fade: by(m?.fade) };
}
export const bandOf = (t: MadeThing, bands: Bands): Record<string, unknown> => ({ ...veiled(t.murk, bands), ...each(STUFFS, i => [[`r${i}`, t.stuffs[i] ? colour(bands, t.stuffs[i].sent) : [0, 0, 0, 0]]]), ...each(DYES.length, i => [[`y${i}`, colour(bands, DYES[i]!)]]) });

/** A number as its whole part's last 32 bits, as the makers' 64-bit cells wrap, and the rest: -1 when a small number added to it would be lost, -2 past 2^63, where their cells end. */
export function big(x: number): [cell: number, part: number] {
  const w = Math.floor(x);
  return w >= 2 ** 63 ? [0xffffffff, -2] : [Number(BigInt(w) & 0xffffffffn), w >= 2 ** 53 ? -1 : x - w];
}
const CELLS = 21;
export const PIECE_ROW = { fixed: { x: 'vec3f', seed_low: 'u32', y: 'vec3f', seed_high: 'u32', z: 'vec3f', at: 'vec3f', ...each(CELLS, i => [[`c${i}`, 'u32' as const], [`p${i}`, 'f32' as const]]) } } as const;
/** What the patterns make of a seed: grime 4, foil and grain 4, soot 5, veins 5 and 3 (made.wgsl reads them in this order). */
export function spotValues(s: Spot): Record<string, unknown> {
  const seed = Number(s.seed), octaves = (k: number, n: number) => { const o: [number, number][] = []; let f = 1; for (let i = 0; i < n; i++) { o.push(big(k * f + i * 17.13)); f *= 2.03; } return o; };
  const cells = [...octaves(seed * 0.37, 4), ...[1.7, 2, 6, 1].map(k => big(seed * k)), ...octaves(seed, 5), ...octaves(seed * 0.1 * 3, 5), ...[1.3, 1, 3.1].map(k => big(seed * 0.1 * k))];
  return { x: s.axes[0], y: s.axes[1], z: s.axes[2], at: s.at, seed_low: Number(s.seed & 0xffffffffn), seed_high: Number(s.seed >> 32n), ...each<number>(CELLS, i => [[`c${i}`, cells[i]![0]], [`p${i}`, cells[i]![1]]]) };
}
