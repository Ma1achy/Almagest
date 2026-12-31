import { placedItems } from '../../../makers/built/made/placement';
import { worldKind } from '../../../engine/run/things/kind';
import type { Item } from '../../../makers/shared/records/things';
import { phase, rate } from '../../../universe/time/clock';
import { MADE_MAKER, TRIANGLE, trianglesOf } from '../../../makers/built/made/core';
import type { Fields } from '../../../engine/run/fields/index';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { LaidRecord } from '../../../makers/shared/records/things';
import { PIECE_ROW, ROUND, ROW, bandOf, fixedOf, roundWords, spotValues, type MadeThing, type Spot } from '../../../makers/built/made/things';
import { lineAt, site } from '../../../engine/simulate/nods/stand';
import { standing } from '../../../core/physics/frames/stand';

export const CELLS = [2.5, 5, 10, 25, 60, 150, 400, 1000, 0] as const, FINEST = 6000, SOLID_CELLS = 1000;
// source: a point set down at the middle of its cube has moved half a side of it, root mean square, sqrt(3 / 12)
const MOVED = 0.5;
const offOf = (t: MadeThing, l: number) => MOVED * t.sizeM * t.spanM / (CELLS[l] || FINEST);
const keys = new Map<string, object>(), ofRun = (t: MadeThing) => { const k = `${t.line}|${t.run.shape}|${t.run.from}`; return keys.get(k) ?? keys.set(k, { line: t.line, shape: t.run.shape, from: t.run.from, to: t.run.to, spanM: t.spanM, ...t.run.shape === ROUND && { low: t.run.low, high: t.run.high } }).get(k)!; };
interface Asked { line: string; shape: number; from: number; to: number; spanM: number; low?: Vector3; high?: Vector3 }
const run = (l: number) => (q: Asked) => { const words = q.shape === ROUND ? roundWords(q.low!, q.high!) : trianglesOf(q.line, q, CELLS[l] ? q.spanM / CELLS[l]! : 0), n = words.length / TRIANGLE; return { index: Uint32Array.from({ length: 3 * n }, (_, i) => i), words }; };

const sites = new Map<string, ReturnType<typeof site>>();
function setDown(l: LaidRecord, radiusM: number, fields: Fields): LaidRecord | null {
  const { address } = l.find!; let s = sites.get(address);
  if (s === undefined) sites.set(address, s = site(l.find!, l.body, radiusM, { height: p => fields.at('land.height', p), water: p => fields.at('water.level', p) }));
  return s && { ...l, offset: s.dir.map(x => x * (radiusM + s.height)) as [number, number, number], turn: standing(s.dir, s.heading) };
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
const FAR_M = 6e8;
// source: OURS, a hand that has grown the moon holds 400 MB and took 7 s for it, its cuts 5 s a level, so the hand that places a scene cuts it too
export const madeThing = worldKind({
  id: 'made-thing',
  alone: true,
  under: ['body', 'system', 'galaxy'],
  fields: { reads: ['land.height', 'water.level'] },
  settings: { laid: { default: '' as string, help: 'The records of the scene shown (BodyScene.laid), in words' } },
  wanted: scene => { const mine = scene.laid?.filter(l => l.kind === 'made-thing'); return mine?.length ? { laid: JSON.stringify(mine.map(l => ({ ...l, line: lineAt(l, scene.time) }))) } : null; },
  place: { layers: [{ cellM: 1e9, reachM: FAR_M }, { cellM: 1e14, reachM: 1e13 }], *items(ctx, cell): Iterable<Item<MadeThing, Spot>> {
    if (!ctx.settings.laid) return;
    let first = 0;
    for (const said of JSON.parse(String(ctx.settings.laid)) as LaidRecord[]) {
      if (said.body !== ctx.body?.id) continue;
      if (said.alone) { if (cell.layer === 1 && cell.at[0] === 0) { const items = placedItems(said.line, { frame: cell.frame.split('/')[0]!, offset: [0, 0, 0], turn: said.turn, way: said.way! }, first); first += items.length; yield* items; } continue; }
      if (cell.layer === 1) continue;
      const l = said.find ? setDown(said, ctx.body.radiusM, ctx.fields) : said;
      if (!l || cell.at[0] !== 0) continue;
      const items = placedItems(l.line, { frame: cell.frame, offset: [...l.offset], turn: l.turn }, first); first += items.length; yield* items;
    }
  } },
  fume: t => t.fires ?? [], lamps: t => t.lamps ?? [],
  reachM: (item: Item<MadeThing, Spot>) => item.data.reachM,
  levels: [
    { corners: 36, error: (t: MadeThing) => ({ lengthM: t.sizeM * t.spanM, light: 0.3 }), bytes: () => 0 },
    ...CELLS.map((c, l) => ({ needs: { job: `cut${l + 1}` }, error: (t: MadeThing) => ({ lengthM: offOf(t, l), light: 0.01 }), bytes: (t: MadeThing) => 4 * (TRIANGLE + 3) * Math.min(t.run.to - t.run.from, c ? 6 * c * c : Infinity) })),
  ],
  row: MADE_ROW,
  time: (t, now) => ({ way: t.turns?.perS ? 2 * Math.PI * phase(now, rate(1 / t.turns.perS)) : 0 }),
  fixed: fixedValues,
  band: bandValues,
  piece: { row: PIECE_ROW, values: spotValues },
  solid: {
    estimateMs: 2500, keep: MADE_MAKER, of: (t: MadeThing) => t.turns || t.run.shape === ROUND ? null : ofRun(t), at: ({ axes: [x, y, z], at: o }: Spot) => ({ rows: [0, 1, 2].flatMap(i => [x[i]!, y[i]!, z[i]!, o[i]!]) }),
    faces: (q: Asked) => {
      const v = trianglesOf(q.line, q, q.to - q.from > 2e5 ? q.spanM / SOLID_CELLS : 0), f = new Float32Array(v.buffer, v.byteOffset, v.length), n = Math.floor(v.length / TRIANGLE), p = new Float32Array(9 * n);
      for (let i = 0; i < n; i++) p.set(f.subarray(TRIANGLE * i, TRIANGLE * i + 9), 9 * i);
      return { p, f: Uint32Array.from({ length: 3 * n }, (_, i) => i) };
    },
  },
  jobs: Object.fromEntries(CELLS.map((_, l) => [`cut${l + 1}`, { estimateMs: 2500, keep: `${MADE_MAKER}|${l}`, alone: () => 'made-thing', of: ofRun, run: run(l) }])),
});
