import { worldKind } from '../../../engine/run/things/kind';
import type { Item, PieceGroup } from '../../../makers/shared/records/things';
import type { Quat } from '../../../core/physics/matter/types';
import { NONE, materialRow, type MaterialRow, type Vector3 } from '../../../core/physics/matter/types';
import { LEAF_M, substance } from '../../../core/physics/matter/substances/index';
import { plantGround } from '../../../engine/simulate/life/plant-ground';
import { madeShare } from '../../../engine/run/things/ground/made';
import { cellMiddle, inCell } from '../../../engine/run/things/place';
import { inFrame, standing } from '../../../core/physics/frames/stand';
import { smooth } from '../../../makers/life/flora/kit';
import { suits } from '../../../makers/life/flora/species';
import { FERNS, REACH, library } from './frond';

export interface Patch { reachM: number; seenM: number }
export interface Fern { at: Vector3; turn: Quat; size: number; form: number; own: number }

const CELL = 24, SEEN = 60, ROOM = 0.7, BLOCKS = 6;
const NICHE = { T: 11, dT: 8, wet: 0.65, dw: 0.25, shade: 0.8 };
const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const BLADE = { ...of('fern leaf', 0.45), thickM: LEAF_M }, STALK = of('oak bark', 0.5), LIBRARY_KEY = {};

export function patch(n: number, place: Item<Patch>['place'], blocks: readonly (readonly Fern[])[]): Item<Patch, Fern> | null {
  const pieces = blocks.flat();
  if (!pieces.length) return null;
  const body = REACH * Math.max(...pieces.map(f => f.size));
  const groups = blocks.filter(b => b.length).map((b): PieceGroup => {
    const mid = (i: 0 | 1 | 2) => {
      const v = b.map(f => f.at[i]);
      return (Math.min(...v) + Math.max(...v)) / 2;
    };
    const at: Vector3 = [mid(0), mid(1), mid(2)];
    return { count: b.length, at, reachM: body + Math.max(...b.map(f => Math.hypot(f.at[0] - at[0], f.at[1] - at[1], f.at[2] - at[2]))) };
  });
  return { n, place, data: { reachM: body + Math.max(...pieces.map(f => Math.hypot(...f.at))), seenM: SEEN }, pieces, groups };
}

export const fern = worldKind({
  id: 'fern',
  matter: [],
  under: ['body'],
  wanted: scene => scene.spheres.some(({ land }) => plantGround(land) || !!land?.place) ? {} : null,
  settings: { amount: { default: 1, range: [0, 2], help: 'Ferns where they can grow, times what the climate would bear.' } },
  place: {
    layers: [{ cellM: CELL, reachM: SEEN }],
    *items(ctx, cell) {
      const body = ctx.body;
      if (!body || (!body.land?.place && !plantGround(body.land))) return;
      const made = madeShare(body), middle = cellMiddle(cell, body.radiusM).dir, height = (dir: Vector3) => ctx.fields.at('land.height', { body: body.id, dir, radiusM: body.radiusM }), here = { body: body.id, dir: middle, radiusM: body.radiusM };
      const fit = suits(NICHE, ctx.fields.at('climate', here)) * ctx.settings.amount * (0.15 + 0.85 * smooth(1, 0.55, ctx.fields.at('cover', here).light));
      if (fit < 0.02) return;
      const base = body.radiusM + height(middle), turn = standing(middle), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, origin: Vector3 = [middle[0] * base, middle[1] * base, middle[2] * base];
      const n = BLOCKS * Math.round(CELL / ROOM / BLOCKS), side = n / BLOCKS, blocks: Fern[][] = Array.from({ length: BLOCKS * BLOCKS }, () => []);
      const lumps = (u: number, v: number) => { const x = u * 6, y = v * 6, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, at = (a: number, b: number) => ctx.chance(b * 7 + a, 9); return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, u = (i + ctx.chance(k, 1)) / n, v = (j + ctx.chance(k, 2)) / n;
        if (ctx.chance(k, 0) >= fit * Math.min(1, Math.max(0, 3 * lumps(u, v) - 1.3))) continue;
        const dir = inCell(cell, u, v);
        if (made(dir) >= 0.5) continue;
        if (ctx.fields.at('water.level', { body: body.id, dir, radiusM: body.radiusM }) !== null) continue;
        const r = body.radiusM + height(dir) - 0.02, d: Vector3 = [dir[0] * r - origin[0], dir[1] * r - origin[1], dir[2] * r - origin[2]], a = Math.PI * ctx.chance(k, 3);
        const at: Vector3 = [
          d[0] * axes[0][0] + d[1] * axes[0][1] + d[2] * axes[0][2],
          d[0] * axes[1][0] + d[1] * axes[1][1] + d[2] * axes[1][2],
          d[0] * axes[2][0] + d[1] * axes[2][1] + d[2] * axes[2][2],
        ];
        blocks[Math.floor(j / side) * BLOCKS + Math.floor(i / side)]!.push({
          at,
          turn: [0, 0, Math.sin(a), Math.cos(a)],
          size: 0.6 + 0.6 * ctx.chance(k, 4),
          form: Math.floor(FERNS * ctx.chance(k, 5)),
          own: ctx.chance(k, 6),
        });
      }
      const item = patch(0, { frame: cell.frame, offset: [...origin], turn }, blocks);
      if (item) yield item;
    },
  },
  reachM: item => item.data.reachM,
  // source: ESTIMATE, matched to tree/index.ts
  levels: [
    { error: () => ({ lengthM: 0.02, light: 0.01 }), corners: 24, bytes: () => 0 },
    { error: () => ({ lengthM: 0.007, light: 0.01 }), needs: { job: 'broad' }, bytes: () => 2e5 },
    { error: () => ({ lengthM: 0.003, light: 0.01 }), needs: { job: 'blades' }, bytes: () => 2e6 },
    { error: () => ({ lengthM: 0.001, light: 0.01 }), needs: { job: 'lobes' }, bytes: () => 8e6 },
  ],
  row: { fixed: { seen: 'f32', blade: 'material', stalk: 'material' } },
  fixed: (p: Patch) => ({ seen: p.seenM, blade: BLADE, stalk: STALK }),
  piece: { row: { fixed: { at: 'vec3f', turn: 'quat', size: 'f32', form: 'u32' } }, values: (f: Fern) => ({ at: f.at, turn: f.turn, size: f.size, form: f.form | Math.round(f.own * 255) << 8 }) },
  jobs: { broad: { estimateMs: 150, keep: 'fern-3', of: () => LIBRARY_KEY, run: () => library(2) }, blades: { estimateMs: 150, keep: 'fern-3', of: () => LIBRARY_KEY, run: () => library(1) }, lobes: { estimateMs: 100, keep: 'fern-3', of: () => LIBRARY_KEY, run: () => library(0) } },
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'] },
});
