/** Broken stones lying about on dry ground, from boulders of 4 m to pebbles of 6 cm: one thing is a patch of stones of one size. Smaller ones belong to the ground's own matter. */
import { kind, type Item, type PieceGroup, type Quat } from '../../engine/kind';
import type { MaterialRow, V3 } from '../../core/matter-types';
import { worldFor } from '../../engine/fields/near';
import { cellMiddle, inCell } from '../../engine/place';
import { onPlace } from '../planet/land/placed';
import { facesOf, turnedRows } from '../../engine/solid/bodies';
import { inFrame, standing, turnTo } from '../../engine/stand';
import { BLOCKS, BODIES, CELL, STONES, WIDTHS as ALL, chanceOf, covered, lattice, lying } from '../../engine/strewn';
import { POINT_WORDS, REACH, SHAPES, cut, planesWgsl, pointsOf } from './shape';
import wgsl from './stones.wgsl?raw';

/** `widthM`: long axis of the largest in the patch; the smallest is half of it. `reachM`: of the whole patch. `seenM`: how far from the eye stones of this size are drawn. */
export interface Patch { widthM: number; reachM: number; seenM: number; material: MaterialRow }
/** `at`: its middle, m on the patch's axes. */
export interface Stone { at: V3; turn: Quat; sizeM: number; shape: number; own: number }

/** Widths of the largest of each size, m, each half of the one before. */
export const WIDTHS = ALL.slice(0, BODIES);
/** In widths: how far off stones are drawn. From there on they are bumps of the ground, on the same places. */
const SEEN = 450;
const SHAPE_BITS = 7;

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** One patch from its stones: how far they reach, and their blocks. */
export function patch(n: number, place: Item<Patch>['place'], widthM: number, material: MaterialRow, blocks: readonly (readonly Stone[])[]): Item<Patch, Stone> | null {
  const pieces = blocks.flat(), body = REACH * widthM;
  if (!pieces.length) return null;
  const groups = blocks.filter(b => b.length).map((b): PieceGroup => {
    const at = [0, 1, 2].map(i => { const v = b.map(s => s.at[i]!); return (Math.min(...v) + Math.max(...v)) / 2; }) as unknown as V3;
    return { count: b.length, at, reachM: body + Math.max(...b.map(s => Math.hypot(...minus(s.at, at)))) };
  });
  return { n, place, data: { widthM, material, seenM: SEEN * widthM, reachM: body + Math.max(...pieces.map(s => Math.hypot(...s.at))) }, pieces, groups };
}

/** Shares of the width that a level is off by in 98 of 100 places (tests/unit/kinds/loose-stones.test.ts measures them); sharp corners are cut by up to three times that. */
export const OFF = [0.1, 0.06, 0.012, 0.002] as const;
const level = (i: 0 | 1 | 2 | 3) => ({ error: (p: Patch) => ({ lengthM: OFF[i] * p.widthM, light: 0.01 }) });
/** The library is the same for every patch. */
const LIBRARY_KEY = {};

const supplied = (land: { forcing?: unknown; made?: unknown; place?: unknown; strewn?: unknown }) => {
  if (!land.forcing || land.place || land.strewn) return false;
  const m = land.made;
  return !m || typeof m === 'object' && 'grown' in m;
};

export const looseStones = kind({
  id: STONES,
  wanted: scene => scene.spheres.some(s => s.land && supplied(s.land)) ? {} : null,
  under: ['body'],
  settings: { amount: { default: 1, range: [0, 3], help: 'Stones on the ground, times what the place would have.' } },
  place: {
    layers: WIDTHS.map(w => ({ cellM: CELL * w, reachM: SEEN * w, carried: true as const })),
    *items(ctx, cell) {
      const body = ctx.body, d = WIDTHS[cell.layer ?? 0]!;
      if (!body || body.land?.forcing && !supplied(body.land)) return;
      const placed = body.land?.place && worldFor(body.land, body.radiusM).placed;
      const middle = cellMiddle(cell, body.radiusM).dir, height = (dir: V3) => ctx.fields.at('land.height', { body: body.id, dir, radiusM: body.radiusM }), base = body.radiusM + height(middle);
      const turn = standing(middle), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, origin: V3 = [middle[0] * base, middle[1] * base, middle[2] * base];
      const on = (dir: V3, h: number): V3 => { const r = body.radiusM + h, v = minus([dir[0] * r, dir[1] * r, dir[2] * r], origin); return [dot(v, axes[0]), dot(v, axes[1]), dot(v, axes[2])]; };
      const [nu, nv] = lattice(cell, body.radiusM, d), side = [nu / BLOCKS, nv / BLOCKS] as const;
      const blocks: Stone[][] = [];
      for (let bj = 0; bj < BLOCKS; bj++) for (let bi = 0; bi < BLOCKS; bi++) {
        const block: Stone[] = [], there = inCell(cell, (bi + 0.5) / BLOCKS, (bj + 0.5) / BLOCKS), matter = ctx.fields.at('land.matter', { body: body.id, dir: there, radiusM: body.radiusM });
        const k = (matter.stoneCover ?? covered(matter.broken)) * ctx.settings.amount;
        const chance = chanceOf(d, k);
        for (let j = bj * side[1]; j < (bj + 1) * side[1]; j++) for (let i = bi * side[0]; i < (bi + 1) * side[0]; i++) {
          const n = j * nu + i;
          if (ctx.chance(n, 0) >= chance) continue;
          const u = (i + ctx.chance(n, 1)) / nu, v = (j + ctx.chance(n, 2)) / nv, dir = inCell(cell, u, v);
          // A place made by hand has its own.
          if (placed && onPlace(placed.lie, [...dir], body.radiusM).share > 0) continue;
          const h = height(dir), { sizeM, upM, yaw } = lying(ctx.chance, n, d);
          if (ctx.fields.at('water.level', { body: body.id, dir, radiusM: body.radiusM }) !== null) continue;
          // It lies as the ground slopes under it, a little out of true.
          const eu = 0.5 / nu, ev = 0.5 / nv, p = on(dir, h), a = on(inCell(cell, u + eu, v), height(inCell(cell, u + eu, v))), b = on(inCell(cell, u, v + ev), height(inCell(cell, u, v + ev))), x = minus(a, p), y = minus(b, p);
          const c: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], s = Math.sign(c[2]) / Math.hypot(...c), lean = (q: number) => 0.24 * (ctx.chance(n, q) - 0.5);
          const up: V3 = [c[0] * s + lean(4), c[1] * s + lean(5), Math.max(0.5, c[2] * s)], l = Math.hypot(...up);
          block.push({ at: [p[0], p[1], p[2] + upM], turn: turnTo([up[0] / l, up[1] / l, up[2] / l], yaw), sizeM, shape: Math.floor(8 * ctx.chance(n, 8)) & SHAPE_BITS, own: ctx.chance(n, 9) });
        }
        blocks.push(block);
      }
      const item = patch(0, { frame: cell.frame, offset: [...origin], turn }, d, ctx.fields.at('land.matter', { body: body.id, dir: middle, radiusM: body.radiusM }).material, blocks);
      if (item) yield item;
    },
  },
  reachM: item => item.data.reachM,
  levels: [
    { ...level(0), corners: 240, bytes: () => 0 },
    { ...level(1), corners: 960, bytes: () => 0 },
    { ...level(2), needs: { job: 'cut' }, bytes: () => 0.3 * 2 ** 20 },
    { ...level(3), needs: { job: 'fine' }, bytes: () => 1.9 * 2 ** 20 },
  ],
  row: { fixed: { reach: 'f32', mat: 'material' } },
  fixed: (p: Patch) => ({ reach: p.seenM, mat: p.material }),
  piece: { row: { fixed: { at: 'vec3f', turn: 'quat', size: 'f32', shape: 'u32' } }, values: (s: Stone) => ({ at: s.at, turn: s.turn, size: s.sizeM, shape: s.shape | Math.round(s.own * 255) << 8 }) },
  // A foot goes over those smaller than a hand.
  solid: {
    estimateMs: 100, of: () => LIBRARY_KEY, at: (s: Stone) => s.sizeM < 0.12 ? null : { rows: turnedRows(s.turn, s.sizeM, s.at), part: s.shape },
    faces: () => { const made = cut(12), n = made.index.length, all = new Uint32Array(SHAPES * n), each = pointsOf(12); for (let k = 0; k < SHAPES; k++) for (let i = 0; i < n; i++) all[k * n + i] = made.index[i]! + k * each; return { ...facesOf({ words: made.words, index: all }, POINT_WORDS), parts: Uint32Array.from({ length: SHAPES + 1 }, (_, k) => k * n) }; },
  },
  jobs: { cut: { estimateMs: 150, of: () => LIBRARY_KEY, run: () => cut(12) }, fine: { estimateMs: 1000, of: () => LIBRARY_KEY, run: () => cut(32) } },
  fields: { reads: ['land.height', 'land.matter', 'water.level'] },
  gpu: { wgsl: `${planesWgsl()}\n${wgsl}` },
});
