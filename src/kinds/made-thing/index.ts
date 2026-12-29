/**
 * Whatever the makers of stations, cities in space, craft and instruments make (src/makers/made): one kind, for they all lay triangles of numbered stuffs. Its far levels are the same
 * triangles, fewer (src/makers/made/core/src/less.rs). Colours, seams and wear are the makers' own law (src/makers/made/skin.wgsl).
 */
import { kind, type Item } from '../../engine/kind';
import { phase, rate } from '../../universe/clock';
import { RowLayout } from '../../engine/rows';
import skin from '../../makers/made/skin.wgsl?raw';
import { MADE_MAKER, NoScene, TRIANGLE, trianglesOf } from '../../makers/made/core';
import type { Fields } from '../../engine/fields/index';
import type { V3 } from '../../core/matter-types';
import type { LaidRecord } from '../../engine/body/scene';
import { PIECE_ROW, ROUND, ROW, bandOf, fixedOf, madeItems, roundWords, spotValues, type MadeThing, type Spot } from '../../makers/made/things';
import { lineAt, site } from '../../guide/nods/stand';
import { standing } from '../../engine/stand';
import wgsl from './made.wgsl?raw';
import veil from './veil.wgsl?raw';

/** Its width over the cell of each level that is made; 0: every triangle. */
const CELLS = [10, 25, 60, 150, 400, 1000, 0] as const, FINEST = 6000;
const cellOf = (t: MadeThing, l: number) => CELLS[l] ? t.spanM / CELLS[l]! : 0;
const offOf = (t: MadeThing, l: number) => t.sizeM * t.spanM / (CELLS[l] || FINEST);
/** The same for all things that have this run: made once. */
const keys = new Map<string, object>(), ofRun = (t: MadeThing) => { const k = `${t.line}|${t.run.shape}|${t.run.from}`; return keys.get(k) ?? keys.set(k, { line: t.line, shape: t.run.shape, from: t.run.from, to: t.run.to, spanM: t.spanM, ...t.run.shape === ROUND && { low: t.run.low, high: t.run.high } }).get(k)!; };
interface Asked { line: string; shape: number; from: number; to: number; spanM: number; low?: V3; high?: V3 }
const run = (l: number) => (q: Asked) => { const words = q.shape === ROUND ? roundWords(q.low!, q.high!) : trianglesOf(q.line, q, CELLS[l] ? q.spanM / CELLS[l]! : 0), n = words.length / TRIANGLE; return { index: Uint32Array.from({ length: 3 * n }, (_, i) => i), words }; };

const row = new RowLayout(ROW), piece = new RowLayout(PIECE_ROW, 1), of = (r: RowLayout<any>, name: string) => `${r.fields.find(f => f.name === name)!.at}u`;
const WORDS = { MADE_STUFF: of(row, 'a0'), MADE_BAND: of(row, 'r0'), MADE_DYE: of(row, 'y0'), BOX_LOW: of(row, 'low'), BOX_HIGH: of(row, 'high'), BOX_DIRT: of(row, 'dirt'), BOX_MOST: of(row, 'most'), TURN_AT: of(row, 'pivot'), TURNS: of(row, 'turns'), TURN_AXIS: of(row, 'axis'), TURN_REST: of(row, 'rest'), TURN_WAY: of(row, 'way'), VEIL_UP: of(row, 'veil_up'), VEIL_TOP: of(row, 'veil_top'), VEIL_REACH: of(row, 'veil_reach'), VEIL_G: of(row, 'veil_g'), VEIL_SEA: of(row, 'veil_sea'), VEIL_SCATTER: of(row, 'veil_scatter'), VEIL_LOSS: of(row, 'veil_loss'), VEIL_DAY: of(row, 'veil_day'), VEIL_FADE: of(row, 'veil_fade'),
  SPOT_X: of(piece, 'x'), SPOT_Y: of(piece, 'y'), SPOT_Z: of(piece, 'z'), SPOT_AT: of(piece, 'at'), SPOT_SEED_LOW: of(piece, 'seed_low'), SPOT_SEED_HIGH: of(piece, 'seed_high'), SPOT_CELLS: of(piece, 'c0') };

/** A scene that cannot be made is left out, and said once. */
const lost = new Set<string>();
function itemsOf(...q: Parameters<typeof madeItems>): Item<MadeThing, Spot>[] {
  if (lost.has(q[0])) return [];
  try { return madeItems(...q); } catch (e) { if (!(e instanceof NoScene)) throw e; lost.add(q[0]); console.error(e.message); return []; }
}
/** A small find goes where its world has room for it. */
const sites = new Map<string, ReturnType<typeof site>>();
function setDown(l: LaidRecord, radiusM: number, fields: Fields): LaidRecord | null {
  const { address } = l.find!; let s = sites.get(address);
  if (s === undefined) sites.set(address, s = site(l.find!, l.body, radiusM, { height: p => fields.at('land.height', p), water: p => fields.at('water.level', p) }));
  return s && { ...l, offset: s.dir.map(x => x * (radiusM + s.height)) as [number, number, number], turn: standing(s.dir, s.heading) };
}
/** Things may be this far over the ground they hang from, m: over the Moon's distance. */
const FAR = 6e8;
export const madeThing = kind({
  id: 'made-thing',
  under: ['body', 'system', 'galaxy'],
  fields: { reads: ['land.height', 'water.level'] },
  settings: { laid: { default: '' as string, help: 'The records of the scene shown (BodyScene.laid), in words' } },
  wanted: scene => { const mine = scene.laid?.filter(l => l.kind === 'made-thing'); return mine?.length ? { laid: JSON.stringify(mine.map(l => ({ ...l, line: lineAt(l, scene.time) }))) } : null; },
  // A scene is one cell's: cells so wide that a world has one (engine/place.ts).
  place: { layers: [{ cellM: 1e9, reachM: FAR }, { cellM: 1e14, reachM: 1e13 }], *items(ctx, cell): Iterable<Item<MadeThing, Spot>> {
    if (!ctx.settings.laid) return;
    let first = 0;
    for (const said of JSON.parse(String(ctx.settings.laid)) as LaidRecord[]) {
      // What goes round a sun by itself hangs in the system's own frame: the wide cell of the nearest world has it.
      if (said.body !== ctx.body?.id) continue;
      if (said.alone) { if (cell.layer === 1 && cell.at[0] === 0) { const items = itemsOf(said.line, { frame: cell.frame.split('/')[0]!, offset: [0, 0, 0], turn: said.turn, way: said.way! }, first); first += items.length; yield* items; } continue; }
      if (cell.layer === 1) continue;
      const l = said.find ? setDown(said, ctx.body.radiusM, ctx.fields) : said;
      if (!l || cell.at[0] !== 0) continue;
      const items = itemsOf(l.line, { frame: cell.frame, offset: [...l.offset], turn: l.turn }, first); first += items.length; yield* items;
    }
  } },
  fume: t => t.fires ?? [], lamps: t => t.lamps ?? [],
  reachM: (item: Item<MadeThing, Spot>) => item.data.reachM,
  levels: [
    { corners: 36, error: (t: MadeThing) => ({ lengthM: t.sizeM * t.spanM, light: 0.3 }), bytes: () => 0 },
    ...CELLS.map((c, l) => ({ needs: { job: `cut${l + 1}` }, error: (t: MadeThing) => ({ lengthM: offOf(t, l), light: 0.01 }), bytes: (t: MadeThing) => 4 * (TRIANGLE + 3) * Math.min(t.run.to - t.run.from, c ? 6 * c * c : Infinity) })),
  ],
  row: ROW as unknown as { fixed: Record<string, 'vec4f'>; time: { way: 'f32' }; band: Record<string, 'vec4f'> },
  // How far on by the clock, for a part that turns by it.
  time: (t, now) => ({ way: t.turns?.perS ? 2 * Math.PI * phase(now, rate(1 / t.turns.perS)) : 0 }),
  fixed: t => fixedOf(t) as Record<string, [number, number, number, number]>,
  band: (t, bands) => bandOf(t, bands) as Record<string, [number, number, number, number]>,
  piece: { row: PIECE_ROW, values: spotValues },
  // What turns after the sun and the ball that haze is drawn on stop nobody. A shape of very many triangles goes coarser, as its sixth level.
  solid: {
    estimateMs: 2500, keep: MADE_MAKER, of: (t: MadeThing) => t.turns || t.run.shape === ROUND ? null : ofRun(t), at: ({ axes: [x, y, z], at: o }: Spot) => ({ rows: [0, 1, 2].flatMap(i => [x[i]!, y[i]!, z[i]!, o[i]!]) }),
    faces: (q: Asked) => {
      const v = trianglesOf(q.line, q, q.to - q.from > 2e5 ? q.spanM / CELLS[5] : 0), f = new Float32Array(v.buffer, v.byteOffset, v.length), n = Math.floor(v.length / TRIANGLE), p = new Float32Array(9 * n);
      for (let i = 0; i < n; i++) p.set(f.subarray(TRIANGLE * i, TRIANGLE * i + 9), 9 * i);
      return { p, f: Uint32Array.from({ length: 3 * n }, (_, i) => i) };
    },
  },
  jobs: Object.fromEntries(CELLS.map((_, l) => [`cut${l + 1}`, { estimateMs: 2500, keep: `${MADE_MAKER}|${l}`, of: ofRun, run: run(l) }])),
  gpu: { gloss: true, wgsl: `${Object.entries(WORDS).map(([k, v]) => `const ${k} = ${v};`).join('\n')}\n${skin}\n${wgsl}`, veil },
});
export { cellOf };
