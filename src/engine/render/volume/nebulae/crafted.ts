import type { CraftedRegion } from '../../../../makers/cosmos/galaxy/physics/nebular/crafted/region';
import { Table } from '../../../../core/memory/table';
import { parsecCm } from '../../../../core/physics/constants';
import { craftGas, CRAFT_PIECES, CRAFT_SEGMENTS, hasCrafted, sweptGas, type CraftedGas, type TileRead, type Vector3 } from '../../../../makers/cosmos/galaxy/physics/nebular/crafted/index';
import { buildCraftMap } from '../../../../makers/cosmos/galaxy/physics/nebular/crafted/front';
import { octEncode, type FrontMap } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front';
import { youngBodies, youngUnit, YOUNG_MAX, YOUNG_SHOW, type YoungBodies } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/young';

export const PieceRows = new Table('CRF_PIECE', { ball: ['x', 'y', 'z', 'reach'], place: ['x', 'y', 'z', 'period'], form: ['fold', 'rough', 'first', 'count'] } as const);
export const CapRows = new Table('CRF_CAP', { a: ['x', 'y', 'z', 'radius'], b: ['x', 'y', 'z', 'radius'], gas: ['a', 'b'] } as const);
export const BodyRows = new Table('CRF_BODY', { place: ['x', 'y', 'z', 'size'], axis: ['x', 'y', 'z', 'kind'], look: ['light', 'seed', 'shape', 'from'] } as const);
export const CraftRows = new Table('CRF_BLOCK', { head: ['pieces', 'bodies'], pieces: PieceRows.rows * CRAFT_PIECES, caps: CapRows.rows * CRAFT_SEGMENTS, bodies: BodyRows.rows * YOUNG_MAX } as const);

export interface CraftSource { readonly seed: number; readonly key: number; readonly ageMyr: number; readonly massMsun: number }

export function craftRegion(s: CraftSource, map: FrontMap, tile: TileRead): CraftedRegion | undefined {
  if (!hasCrafted(s.seed, s.key, s.ageMyr)) return;
  const { n, meanR } = map, front = (d: Vector3) => { const [u, v] = octEncode(d); return map.R[Math.min(n - 1, Math.floor(u * n)) + n * Math.min(n - 1, Math.floor(v * n))]!; };
  const site = { seed: s.seed, key: s.key, ageMyr: s.ageMyr, meanR, front };
  const gas = craftGas({ ...site, swept: sweptGas(map) }), young = youngBodies({ ...site, massMsun: s.massMsun, qH: map.qH / 1e49, craft: gas }), made = buildCraftMap(map, gas, tile);
  return { gas, walls: 1 - gas.share, light: made.balance * (1 - young.caught), levels: craftLevels(made.data, map), rows: packCraft(gas, young, meanR, map.qH / 1e49) };
}

// source: e0d9805e3 kinds/nebula/shaders/craft-build.wgsl cb_mip, each level the mean of the one below by the sky each texel covers
function craftLevels(data: Float32Array, { n, solid }: FrontMap): Float32Array[] {
  const levels = [data];
  let below = solid;
  for (let side = n >> 1; side >= 8; side >>= 1) {
    const from = levels.at(-1)!, to = new Float32Array(4 * side * side), sky = new Float32Array(side * side);
    for (let i = 0; i < 4 * side * side; i++) {
      const x = i % (2 * side), y = Math.floor(i / (2 * side)), at = (x >> 1) + side * (y >> 1), w = below[i]!;
      sky[at]! += w;
      for (let c = 0; c < 4; c++) to[4 * at + c]! += w * from[4 * i + c]!;
    }
    for (let i = 0; i < to.length; i++) to[i]! /= sky[i >> 2]!;
    levels.push(to);
    below = sky;
  }
  return levels;
}

const xyz = (v: readonly number[], per = 1) => ({ x: v[0]! / per, y: v[1]! / per, z: v[2]! / per });
// source: shaders/crafted.wgsl, lengths in mean fronts, gas in atoms a square centimetre over one of them, light as a share of the region's
function packCraft(gas: CraftedGas, young: YoungBodies, meanPc: number, light: number) {
  const rows = CraftRows.writeSome({ head: { pieces: gas.pieces.length, bodies: young.bodies.length } }, new Float32Array(4 * CraftRows.rows)) as Float32Array<ArrayBuffer>, column = parsecCm * meanPc;
  let first = 0;
  gas.pieces.forEach((p, k) => {
    PieceRows.write({ ball: { ...xyz(p.centre, meanPc), reach: p.reach / meanPc }, place: { ...xyz(p.phase), period: p.period / meanPc }, form: { fold: p.fold / meanPc, rough: p.rough, first, count: p.segments.length } }, rows, CraftRows.at.pieces + PieceRows.rows * k);
    for (const s of p.segments) CapRows.write({ a: { ...xyz(s.a, meanPc), radius: s.ra / meanPc }, b: { ...xyz(s.b, meanPc), radius: s.rb / meanPc }, gas: { a: s.na * column, b: s.nb * column } }, rows, CraftRows.at.caps + CapRows.rows * first++);
  });
  young.bodies.forEach((b, k) => BodyRows.write({ place: { ...xyz(b.at, meanPc), size: b.size / meanPc }, axis: { ...xyz(b.axis), kind: b.kind },
    look: { light: b.light / light / youngUnit(b.kind, b.seed, b.shape), seed: b.seed, shape: b.shape, from: YOUNG_SHOW[b.kind]![0] } }, rows, CraftRows.at.bodies + BodyRows.rows * k));
  return rows;
}
