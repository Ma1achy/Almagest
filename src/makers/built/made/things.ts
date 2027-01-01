import { succeeded, type Result } from '../../../core/result';
import { linearRgb, reflectanceAt } from '../../../core/physics/light/colour/crossing';
import { interpolateAt as along, mean3 } from '../../../core/physics/light/emission/bands';
import type { Item, PieceGroup, Place } from '../../shared/records/things';
import type { Fume } from '../../shared/records/air/fume';
import type { Lamp } from '../../../core/physics/light/emission/lamp';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { sunIn } from './sunlight';
import { firesIn, lampsIn } from './fire';
import { each as components } from '../../../core/math/geometry/components';
import { packNormal } from '../../../core/math/geometry/normal';
import { EACH, readScene, type SceneFault, TRIANGLE, type Murk, openScene, placesOf, runsOf, stuffOf, turnsOf, type Turning, type Line, type Placed, type Run, type Stuff } from './core';

export { EACH };
export const STUFFS = 24;
export interface MadeThing { line: Line; run: Run; stuffs: readonly Stuff[]; dirtM: number; spanM: number; sizeM: number; reachM: number;   turns?: Turning;   fires?: readonly Fume[]; lamps?: readonly Lamp[];   murk?: Murk }
export interface Spot { axes: Placed['axes']; at: Vector3; seed: bigint }

const long = (v: Vector3) => Math.hypot(...v);
const mid = (r: Run): Vector3 => [
  (r.low[0] + r.high[0]) / 2,
  (r.low[1] + r.high[1]) / 2,
  (r.low[2] + r.high[2]) / 2,
];
const put = (s: Spot, p: Vector3): Vector3 => [
  s.axes[0][0] * p[0] + s.axes[1][0] * p[1] + s.axes[2][0] * p[2] + s.at[0],
  s.axes[0][1] * p[0] + s.axes[1][1] * p[1] + s.axes[2][1] * p[2] + s.at[1],
  s.axes[0][2] * p[0] + s.axes[1][2] * p[1] + s.axes[2][2] * p[2] + s.at[2],
];
const foot = (t: Turning, p: Vector3): Vector3 => {
  const k = (p[0] - t.at[0]) * t.axis[0] + (p[1] - t.at[1]) * t.axis[1] + (p[2] - t.at[2]) * t.axis[2];
  return [t.at[0] + k * t.axis[0], t.at[1] + k * t.axis[1], t.at[2] + k * t.axis[2]];
};
const boxOf = ({ axes }: Spot, { low, high }: Run): Vector3 => components(i => axes.reduce((sum, axis, k) => sum + Math.abs(axis[i]!) * (high[k]! - low[k]!) / 2, 0));
const MOST_PIECES = 60000, GROUPS = 96;

function together(all: { s: Spot; at: Vector3 }[], most: number): { s: Spot; at: Vector3 }[][] {
  if (all.length <= most) return [all];
  const ends = [0, 1, 2].map(i => {
    let a = Infinity, b = -Infinity;
    for (const p of all) { a = Math.min(a, p.at[i]!); b = Math.max(b, p.at[i]!); }
    return b - a;
  });
  const k = ends.indexOf(Math.max(...ends));
  const sorted = [...all].sort((a, b) => a.at[k]! - b.at[k]!);
  const h = sorted.length >> 1;
  return [...together(sorted.slice(0, h), most), ...together(sorted.slice(h), most)];
}

export const ROUND = -1;
const BLACK: Stuff = {
  sent: [0, 0, 0, 0, 0, 0, 0, 0], front: 0, rough: 1, sizeM: 1, kelvin: 0,
  glow: 0, glowKelvin: 0, worn: 0, pattern: 0,
  metal: false, listed: false, sided: false, craft: false, wear: Array<number>(13).fill(0),
};
export function roundWords(low: Vector3, high: Vector3): Uint32Array<ArrayBuffer> {
  const w = new Uint32Array(12 * TRIANGLE), f = new Float32Array(w.buffer);
  for (let face = 0; face < 6; face++) for (let half = 0; half < 2; half++) {
    const o = (2 * face + half) * TRIANGLE, k = face >> 1, far = face & 1;
    const n: [number, number, number] = [0, 0, 0];
    n[k] = far ? -1 : 1;
    (half ? [[0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [1, 1]]).forEach(([a, b], c) => {
      const q = [0, 0, 0];
      q[k] = far; q[(k + 1) % 3] = a!; q[(k + 2) % 3] = b!;
      q.forEach((x, i) => { f[o + 3 * c + i] = x ? high[i]! : low[i]!; });
      w[o + 9 + c] = packNormal(n);
    });
  }
  return w;
}
export function madeItems(line: Line, place: Place, first = 0, only: (shape: number) => boolean = () => true, lit = true): Result<Item<MadeThing, Spot>[], SceneFault> {
  const opened = openScene(line);
  if (!opened.ok) return opened;
  const read = readScene(line, () => ({
    about: opened.value, stuffs: stuffOf(line), places: placesOf(line), turns: turnsOf(line), runs: runsOf(line, EACH),
  }));
  if (!read.ok) return read;
  const { about: { dirtM, murk, eye }, stuffs, places, turns, runs } = read.value;
  const turning = new Map(turns.map(t => [places[t.place]!.shape, t])), by = new Map<number, Spot[]>(), out: Item<MadeThing, Spot>[] = [];
  for (const p of places) { const l = by.get(p.shape); if (l) l.push(p); else by.set(p.shape, [p]); }
  for (const run of runs) {
    const spots = by.get(run.shape); if (!spots || !only(run.shape)) continue;
    const turns = turning.get(run.shape), m = mid(run);
    const spanM = 2 * long([run.high[0] - m[0], run.high[1] - m[1], run.high[2] - m[2]]);
    const stretch = (s: Spot) => Math.max(...s.axes.map(long));
    const all = spots.map(s => ({ s, at: put(s, m) }));
    for (const some of together(all, MOST_PIECES)) {
      const groups: PieceGroup[] = [], pieces: Spot[] = [];
      for (const g of together(some, Math.max(8, Math.ceil(some.length / GROUPS)))) {
        const axisMid = (i: 0 | 1 | 2): number => {
          let a = Infinity, b = -Infinity;
          for (const p of g) { a = Math.min(a, p.at[i]); b = Math.max(b, p.at[i]); }
          return (a + b) / 2;
        };
        const base: Vector3 = [axisMid(0), axisMid(1), axisMid(2)];
        const at: Vector3 = turns ? foot(turns, base) : base;
        groups.push({
          count: g.length, at,
          reachM: 1.0001 * Math.max(...g.map(p => long([p.at[0] - at[0], p.at[1] - at[1], p.at[2] - at[2]]) + stretch(p.s) * spanM / 2)) + 1e-3,
          ...g.length === 1 && !turns && { half: boxOf(g[0]!.s, run) },
        });
        pieces.push(...g.map(p => p.s));
      }
      out.push({
        n: first + out.length, place,
        data: {
          line, run, stuffs: run.stuffs.map(i => stuffs[i]!), dirtM, spanM,
          sizeM: Math.max(...some.map(p => stretch(p.s))),
          reachM: Math.max(...groups.map(g => long(g.at as Vector3) + g.reachM)),
          ...turns && { turns }, ...murk && { murk },
        },
        pieces, groups,
      });
    }
  }
  if (murk?.sea && !first) {
    const r = 1.2 * murk.reachM;
    const run: Run = {
      shape: ROUND, from: 0, to: 12,
      low: [eye[0] - r, eye[1] - r, eye[2] - r],
      high: [eye[0] + r, eye[1] + r, eye[2] + r],
      most: 0, stuffs: [0], foldM: 0,
    };
    const spot: Spot = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at: [0, 0, 0], seed: 0n };
    out.push({
      n: out.length, place,
      data: { line, run, stuffs: [BLACK], dirtM: 0, spanM: 2 * r * Math.sqrt(3), sizeM: 1, reachM: long(eye) + 2 * r, murk },
      pieces: [spot], groups: [{ count: 1, at: eye, reachM: r * Math.sqrt(3) }],
    });
  }
  if (out[0] && !first && lit) {
    const lights = readScene(line, () => ({ fires: firesIn(line), lamps: lampsIn(line) }));
    if (!lights.ok) return lights;
    const { fires, lamps } = lights.value;
    Object.assign(out[0].data, fires.length && { fires }, lamps.length && { lamps });
  }
  return succeeded(out);
}

// source: skin.rs, wavelengths in um and pattern dyes ordered as src/kinds/built/models/skin.wgsl
const KNOTS = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6];
export const DYES: readonly (readonly number[])[] = [
  [0.3, 0.55, 0.72, 0.85, 0.95, 1, 1, 1], [0.35, 0.60, 0.76, 0.88, 0.96, 1, 1, 1],
  [0.5, 0.55, 0.56, 0.56, 0.6, 0.6, 0.6, 0.3], [0.4, 0.62, 0.76, 0.86, 0.95, 1, 1, 1],
  [0.05, 0.09, 0.16, 0.19, 0.36, 0.38, 0.3, 0.05], [0.2, 0.35, 0.42, 0.44, 0.45, 0.4, 0.3, 0.2],
  [0.06, 0.06, 0.07, 0.24, 0.3, 0.1, 0.05, 0.03], [0.03, 0.04, 0.125, 0.11, 0.45, 0.25, 0.09, 0.03],
  [0.90, 0.93, 0.92, 0.90, 0.78, 0.09, 0.05, 0.01], [0.055, 0.085, 0.105, 0.122, 0.150, 0.24, 0.27, 0.05],
  [0.10, 0.20, 0.22, 0.235, 0.26, 0.3, 0.3, 0.1], [0.4, 0.62, 0.72, 0.8, 0.9, 1, 1, 1],
  [0.03, 0.035, 0.03, 0.11, 0.25, 0.12, 0.06, 0.03], [0.030, 0.034, 0.037, 0.041, 0.05, 0.07, 0.08, 0.06],
  [0.08, 0.15, 0.21, 0.29, 0.38, 0.4, 0.35, 0.08], [0.035, 0.045, 0.055, 0.072, 0.11, 0.18, 0.2, 0.07],
  [0.80, 0.85, 0.86, 0.85, 0.80, 0.25, 0.15, 0.04], [0.07, 0.12, 0.155, 0.19, 0.25, 0.3, 0.3, 0.06],
];
// source: rust/src/band.rs reads no light between 0.35 and 0.465 um; the edge of rutile white at 0.41 um, and paints and metals are even over it
const EDGE_UM = 0.41, SEEN = [KNOTS[0]!, EDGE_UM, ...KNOTS.slice(1)];
export const sentAt = (sent: readonly number[], um: number) => along(SEEN, [sent[0]!, sent[1]!, ...sent.slice(1)], um);
export const colour = (bands: Bands, sent: readonly number[]) => [...mean3(bands, um => sentAt(sent, um)), 0] as [number, number, number, number];
const each = <T>(n: number, f: (i: number) => [string, T][]): Record<string, T> =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => f(i)).flat());

export const ROW = {
  fixed: {
    low: 'vec3f', dirt: 'f32', high: 'vec3f', most: 'u32', pivot: 'vec3f', turns: 'u32',
    axis: 'vec3f', rest: 'vec3f', veil_up: 'vec3f', veil_top: 'f32', veil_reach: 'f32', veil_g: 'f32', veil_sea: 'u32',
    ...each(STUFFS, i => [
      [`a${i}`, 'u32' as const], [`b${i}`, 'vec3f' as const],
      ...['c', 'd', 'e', 'f', 'g'].map(k => [`${k}${i}`, 'vec4f'] as [string, 'vec4f']),
    ]),
  },
  time: { way: 'f32' },
  band: {
    veil_scatter: 'vec4f', veil_loss: 'vec4f', veil_day: 'vec4f', veil_fade: 'vec4f',
    ...each(STUFFS, i => [[`r${i}`, 'vec4f' as const]]),
    ...each(DYES.length, i => [[`y${i}`, 'vec4f' as const]]),
  },
} as const;
export function fixedOf(t: MadeThing): Record<string, unknown> {
  return {
    low: t.run.low, high: t.run.high, dirt: t.dirtM, most: t.run.most,
    pivot: t.turns?.at ?? [0, 0, 0], turns: t.turns ? t.turns.perS ? 2 : 1 : 0,
    axis: t.turns?.axis ?? [1, 0, 0], rest: t.turns?.rest ?? [0, 1, 0],
    veil_up: t.murk?.up ?? [0, 0, 1], veil_top: Math.min(t.murk?.topM ?? 0, 1e9),
    veil_reach: t.murk?.reachM ?? 0, veil_g: t.murk?.g ?? 0, veil_sea: Number(!!t.murk?.sea),
    ...each<unknown>(STUFFS, i => {
      const s = t.stuffs[i], w = s?.wear ?? Array(13).fill(0) as number[];
      const flags = s
        ? s.pattern | Number(s.craft) << 6 | Number(s.metal) << 7 | Number(s.listed) << 8 | Number(s.sided) << 9
        : 0;
      return [
        [`a${i}`, flags],
        [`b${i}`, s ? [s.front, s.rough, s.sizeM] : [0, 1, 1]],
        [`c${i}`, s ? [s.kelvin, s.glow, s.glowKelvin, s.worn] : [0, 0, 0, 0]],
        [`d${i}`, [s?.sent[2] ?? 0, w[0], w[1], w[2]]],
        [`e${i}`, [w[3], w[4], w[5], w[6]]],
        [`f${i}`, [w[7], w[8], w[9], w[10]]],
        [`g${i}`, [w[11], w[12], 0, 0]],
      ];
    }),
  };
}
function veiled(m: Murk | undefined, bands: Bands): Record<string, unknown> {
  const seen = !!m && mean3(bands, um => um)[1] < 0.8;
  const by = (v: Vector3 | undefined, k: readonly number[] = [1, 1, 1]) => seen
    ? [...mean3(bands, um => reflectanceAt(linearRgb(...v!), um)).map((x, c) => x * k[c]!), 0]
    : [0, 0, 0, 0];
  return {
    veil_scatter: by(m?.scatter), veil_loss: by(m?.loss),
    veil_day: by(m?.day, seen ? sunIn(bands).map(x => x / 133) : undefined),
    veil_fade: by(m?.fade),
  };
}
export const bandOf = (t: MadeThing, bands: Bands): Record<string, unknown> => ({
  ...veiled(t.murk, bands),
  ...each(STUFFS, i => [[`r${i}`, t.stuffs[i] ? colour(bands, t.stuffs[i].sent) : [0, 0, 0, 0]]]),
  ...each(DYES.length, i => [[`y${i}`, colour(bands, DYES[i]!)]]),
});

export function big(x: number): [cell: number, part: number] {
  const w = Math.floor(x);
  return w >= 2 ** 63 ? [0xffffffff, -2] : [Number(BigInt(w) & 0xffffffffn), w >= 2 ** 53 ? -1 : x - w];
}
const CELLS = 21;
export const PIECE_ROW = {
  fixed: {
    x: 'vec3f', seed_low: 'u32', y: 'vec3f', seed_high: 'u32', z: 'vec3f', at: 'vec3f',
    ...each(CELLS, i => [[`c${i}`, 'u32' as const], [`p${i}`, 'f32' as const]]),
  },
} as const;
export function spotValues(s: Spot): Record<string, unknown> {
  const seed = Number(s.seed);
  const octaves = (k: number, n: number) => {
    const o: [number, number][] = [];
    let f = 1;
    for (let i = 0; i < n; i++) { o.push(big(k * f + i * 17.13)); f *= 2.03; }
    return o;
  };
  const cells = [
    ...octaves(seed * 0.37, 4), ...[1.7, 2, 6, 1].map(k => big(seed * k)),
    ...octaves(seed, 5), ...octaves(seed * 0.1 * 3, 5),
    ...[1.3, 1, 3.1].map(k => big(seed * 0.1 * k)),
  ];
  return {
    x: s.axes[0], y: s.axes[1], z: s.axes[2], at: s.at,
    seed_low: Number(s.seed & 0xffffffffn), seed_high: Number(s.seed >> 32n),
    ...each<number>(CELLS, i => [[`c${i}`, cells[i]![0]], [`p${i}`, cells[i]![1]]]),
  };
}
