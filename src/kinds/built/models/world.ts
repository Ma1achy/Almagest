import { placedItems } from '../../../makers/built/made/placement';
import { unrested, worldKind, type Cell, type PlaceContext, type Share } from '../../../engine/run/things/kind';
import type { Item } from '../../../makers/shared/records/things';
import { phase, rate } from '../../../universe/time/clock';
import { MADE_MAKER, TRIANGLE, burns, firstForm, foldedAway, opening, standsKept, trianglesOf } from '../../../makers/built/made/core';
import type { Fields } from '../../../engine/run/fields/index';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { LaidRecord } from '../../../makers/shared/records/things';
import { PIECE_ROW, ROUND, ROW, bandOf, fixedOf, roundWords, spotValues, type MadeThing, type Spot } from '../../../makers/built/made/things';
import { lineAt, site } from '../../../engine/simulate/nods/stand';
import { standingOver } from '../../../engine/run/things/ground/stand-frame';
import { placedOver, type Figured } from '../../../makers/land/planet-sites/land/ground/datum-radius';

// source: made-moon beside a loaded machine, the mean of its 273 pieces of 9,000 triangles; the whole piece is copied out and only the coarser cuts are worked out
const CUTS = [{ cells: 2.5, ms: 10 }, { cells: 5, ms: 10 }, { cells: 10, ms: 10 }, { cells: 25, ms: 12 }, { cells: 60, ms: 15 }, { cells: 150, ms: 18 }, { cells: 400, ms: 19 }, { cells: 1000, ms: 19 }, { cells: 0, folds: 1, ms: 1 }, { cells: 0, folds: 1 / 2, ms: 1 }, { cells: 0, folds: 3 / 16, ms: 1 }, { cells: 0, ms: 1 }] as const;
export const CELLS = CUTS.map(cut => cut.cells), FOLDS = CUTS.map(cut => 'folds' in cut ? cut.folds : 0), FINEST = 6000, SOLID_CELLS = 1000;
// source: the same 273 pieces, 1.7 triangles for each square of 25 cells and 1.3 of 60; 150 cells kept 83 of 100 triangles and took 35 times as long as the whole piece
const TRIANGLES_A_CELL = 1.5, WORTH = 0.7;
const saves = (t: MadeThing, cells: number) => TRIANGLES_A_CELL * cells ** 2 < WORTH * (t.run.to - t.run.from);
// source: a point set down at the middle of its cube has moved half a side of it, root mean square, sqrt(3 / 12)
const MOVED = 0.5;
const offOf = (t: MadeThing, l: number): number => {
  const cells = CELLS[l]!, wideM = t.sizeM * t.spanM;
  if (FOLDS[l]) return t.run.foldM ? Math.min(MOVED * FOLDS[l]! * t.run.foldM * t.sizeM, offOf(t, l - 1)) : offOf(t, l - 1);
  if (!cells) return MOVED * wideM / FINEST;
  return saves(t, cells) ? MOVED * wideM / cells : l ? offOf(t, l - 1) : wideM;
};
const keys = new Map<string, object>(), ofRun = (t: MadeThing) => { const k = `${t.line}|${t.run.shape}|${t.run.from}`; return keys.get(k) ?? keys.set(k, { line: t.line, shape: t.run.shape, from: t.run.from, to: t.run.to, spanM: t.spanM, foldM: t.run.foldM, ...t.run.shape === ROUND && { low: t.run.low, high: t.run.high } }).get(k)!; };
interface Asked { line: string; shape: number; from: number; to: number; spanM: number; foldM: number; low?: Vector3; high?: Vector3 }
function countedTo(n: number): Uint32Array<ArrayBuffer> {
  const all = new Uint32Array(n);
  for (let i = 0; i < n; i++) all[i] = i;
  return all;
}
// source: src/makers/built/made/kept/forms.ts, the cut of 5 cells stands for the one of 2.5 too
const FIRST_LEVELS = 2;
const waits = (q: Asked, l: number) => q.shape !== ROUND && !(l < FIRST_LEVELS && standsKept(q.line));
function cut(q: Asked, l: number): Uint32Array<ArrayBuffer> {
  if (q.shape === ROUND) return roundWords(q.low!, q.high!);
  const first = l < FIRST_LEVELS && firstForm(q.line, q);
  if (first) return first;
  // source: OURS, the coarsest grid can swallow a flat piece whole; the next that leaves something stands for it
  for (let level = l;; level++) {
    const cells = CELLS[level]!, words = trianglesOf(q.line, q, cells ? q.spanM / cells : -FOLDS[level]! * q.foldM);
    if (words.length || !cells) return words;
    if (foldedAway(q.line, q, q.spanM / cells)) return new Uint32Array(TRIANGLE);
  }
}
const run = (l: number) => (q: Asked) => { const words = cut(q, l); return { index: new Uint32Array(0), corners: 3 * words.length / TRIANGLE, words }; };

const sites = new Map<string, ReturnType<typeof site>>();
function setDown(l: LaidRecord, body: Figured, fields: Fields): LaidRecord | null {
  const { address } = l.find!; let s = sites.get(address);
  if (s === undefined) sites.set(address, s = site(l.find!, l.body, body.radiusM, { height: p => fields.at('land.relief', p), water: p => fields.at('water.level', p) }));
  return s && { ...l, offset: placedOver(body, [...s.dir], s.height), turn: standingOver(body, s.dir, s.heading) };
}
type RowValue = number | readonly [number, number, number] | readonly [number, number, number, number];
type Vec4 = readonly [number, number, number, number];
const MADE_ROW: {
  fixed: Record<string, 'u32' | 'f32' | 'vec3f' | 'vec4f'>;
  time: { way: 'f32' };
  band: Record<string, 'vec4f'>;
} = ROW;
function fixedValues(t: MadeThing): Record<string, RowValue> {
  const out: Record<string, RowValue> = {};
  for (const [k, v] of Object.entries(fixedOf(t))) {
    if (typeof v === 'number') out[k] = v;
    else if (Array.isArray(v) && v.length === 3) out[k] = [v[0]!, v[1]!, v[2]!];
    else if (Array.isArray(v) && v.length === 4) out[k] = [v[0]!, v[1]!, v[2]!, v[3]!];
  }
  return out;
}
function bandValues(t: MadeThing, bands: Parameters<typeof bandOf>[1]): Record<string, Vec4> {
  const out: Record<string, Vec4> = {};
  for (const [k, v] of Object.entries(bandOf(t, bands))) {
    if (Array.isArray(v) && v.length === 4) out[k] = [v[0]!, v[1]!, v[2]!, v[3]!];
  }
  return out;
}
const sceneOf = ({ line }: { readonly line: string }) => `made-thing ${line}`;
const FAR_M = 6e8;
type Made = Item<MadeThing, Spot>;
function* placed(all: Made[], line: string, place: Made['place'] & { way?: LaidRecord['way'] }): Generator<Made | Share<Made> | undefined> {
  const first = all.length;
  if (standsKept(line)) {
    const now = [...all, ...placedItems(line, place, first, undefined, false)];
    yield { share: () => now };
  }
  if (burns(line)) yield* opening(line);
  yield;
  const items = placedItems(line, place, first);
  all.push(...items);
  yield* items;
}
function* stand({ settings, body, fields }: PlaceContext<{ laid: string }>, cell: Cell): Generator<Made | Share<Made> | undefined> {
  if (!settings.laid) return;
  const all: Made[] = [];
  for (const said of JSON.parse(String(settings.laid)) as LaidRecord[]) {
    if (said.body !== body?.id) continue;
    if (said.alone) { if (cell.layer === 1 && cell.at[0] === 0) { yield* placed(all, said.line, { frame: cell.frame.split('/')[0]!, offset: [0, 0, 0], turn: said.turn, way: said.way! }); } continue; }
    if (cell.layer === 1) continue;
    const l = said.find ? setDown(said, body, fields) : said;
    if (!l || cell.at[0] !== 0) continue;
    const frame = l.rides ? `${cell.frame.replace(/\/ground$/, '')}/${l.rides}/turned` : cell.frame;
    yield* placed(all, l.line, { frame, offset: [...l.offset], turn: l.turn });
  }
}
export const madeThing = worldKind({
  id: 'made-thing',
  under: ['body', 'system', 'galaxy'],
  fields: { reads: ['land.relief', 'water.level'] },
  settings: { laid: { default: '' as string, help: 'The records of the scene shown (BodyScene.laid), in words' } },
  wanted: scene => { const mine = scene.laid?.filter(l => l.kind === 'made-thing'); return mine?.length ? { laid: JSON.stringify(mine.map(l => ({ ...l, line: lineAt(l, scene.time) }))) } : null; },
  place: { layers: [{ cellM: 1e9, reachM: FAR_M }, { cellM: 1e14, reachM: 1e13 }], items: (ctx, cell) => unrested(stand(ctx, cell)), steps: stand },
  scene: (t: MadeThing) => sceneOf(t),
  fume: t => t.fires ?? [], lamps: t => t.lamps ?? [],
  reachM: (item: Item<MadeThing, Spot>) => item.data.reachM,
  levels: [
    { corners: 36, error: (t: MadeThing) => ({ lengthM: t.sizeM * t.spanM, light: 0.3 }), bytes: () => 0 },
    ...CELLS.map((c, l) => ({ needs: { job: `cut${l + 1}` }, error: (t: MadeThing) => ({ lengthM: offOf(t, l), light: 0.01 }), bytes: (t: MadeThing) => 4 * TRIANGLE * Math.min(t.run.to - t.run.from, c ? TRIANGLES_A_CELL * c * c : Infinity) })),
  ],
  row: MADE_ROW,
  time: (t, now) => ({ way: t.turns?.perS ? 2 * Math.PI * phase(now, rate(1 / t.turns.perS)) : 0 }),
  fixed: fixedValues,
  band: bandValues,
  piece: { row: PIECE_ROW, values: spotValues },
  solid: {
    estimateMs: 2500, keep: MADE_MAKER, of: (t: MadeThing) => t.turns || t.run.shape === ROUND ? null : ofRun(t), at: ({ axes: [x, y, z], at: o }: Spot) => ({ rows: [0, 1, 2].flatMap(i => [x[i]!, y[i]!, z[i]!, o[i]!]) }),
    scene: (q: Asked) => q.shape === ROUND ? undefined : sceneOf(q),
    opening: (q: Asked) => q.shape === ROUND ? [] : opening(q.line),
    faces: (q: Asked) => {
      const v = trianglesOf(q.line, q, q.to - q.from > 2e5 ? q.spanM / SOLID_CELLS : 0), f = new Float32Array(v.buffer, v.byteOffset, v.length), n = Math.floor(v.length / TRIANGLE), p = new Float32Array(9 * n);
      for (let i = 0; i < n; i++) p.set(f.subarray(TRIANGLE * i, TRIANGLE * i + 9), 9 * i);
      return { p, f: countedTo(3 * n) };
    },
  },
  jobs: Object.fromEntries(CUTS.map(({ ms }, l) => [`cut${l + 1}`, { estimateMs: ms, keep: `${MADE_MAKER}|${l}`, of: ofRun, alone: (q: Asked) => waits(q, l) ? sceneOf(q) : undefined, run: run(l), *steps(q: Asked) { if (waits(q, l)) yield* opening(q.line); return run(l)(q); } }])),
});
