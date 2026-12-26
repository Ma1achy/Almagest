/**
 * Crafted gas of the regions that hold a front map: chosen and packed here, on
 * first need, for crafted-gas.wgsl. Each atlas cell owns one block of rows at
 * the end of vt_tables, so memory is fixed: CRAFT_BLOCK rows of 16 bytes a cell.
 */
import { Table } from '../../engine/table';
import { craftGas, CRAFT_PIECES, CRAFT_SEGMENTS, hasCrafted, sweptGas, type CraftedGas, type TileRead, type V3 } from '../../makers/galaxy/physics/nebular/crafted';
import { buildCraftMap } from '../../makers/galaxy/physics/nebular/crafted-front';
import { buildFrontMap, octEncode, type FrontSource, type GasDensity } from '../../makers/galaxy/physics/nebular/front';
import { youngBodies, youngUnit, YOUNG_MAX, YOUNG_SHOW, type YoungBodies } from '../../makers/galaxy/physics/nebular/young';

/** A piece: centre (pc from the star) and reach; place of its folds and their longest period (pc); fold depth (pc), contrast, first capsule, capsules. */
export const PieceRows = new Table('CRF_PIECE', { ball: ['x', 'y', 'z', 'reach'], place: ['x', 'y', 'z', 'period'], form: ['fold', 'rough', 'first', 'count'] } as const);
/** A capsule: its two ends with their radii, densities there (H per cm^3). */
export const CapRows = new Table('CRF_CAP', { a: ['x', 'y', 'z', 'radius'], b: ['x', 'y', 'z', 'radius'], gas: ['a', 'b'] } as const);
/** A small body: place (pc from the star) and size; axis and kind; light over its unit sum, number, shape, first pixel size it shows at. */
export const BodyRows = new Table('CRF_BODY', { place: ['x', 'y', 'z', 'size'], axis: ['x', 'y', 'z', 'kind'], look: ['light', 'seed', 'shape', 'from'] } as const);
/** One block. */
export const CraftRows = new Table('CRF_BLOCK', { head: ['pieces', 'bodies'], pieces: PieceRows.rows * CRAFT_PIECES, caps: CapRows.rows * CRAFT_SEGMENTS, bodies: BodyRows.rows * YOUNG_MAX } as const);
export const CRAFT_BLOCK = CraftRows.rows;
/** Smallest map that gets pieces: below it they would be under a pixel or two. */
export const CRAFT_MIN_MAP = 128;
/** The quick front map that places the pieces: directions a side, steps. */
const LOOK = { n: 16, steps: 32 };

export interface CraftSource extends FrontSource { seed: number; key: number; massMsun: number }
export interface CraftedRegion { gas: CraftedGas; young: YoungBodies; /** Row 6 of the region without its first number: walls' share, map's share of the light. */ walls: number; light: number; rows: Float32Array<ArrayBuffer> }

/** Pieces and small bodies of one region, or null for a region left to nature. */
export function craftRegion(s: CraftSource, density: GasDensity, tile: TileRead): CraftedRegion | null {
  if (!hasCrafted(s.seed, s.key, s.ageMyr)) return null;
  const map = buildFrontMap(s, density, LOOK.n, LOOK.steps, 0.05), n = LOOK.n;
  const front = (d: V3) => { const [u, v] = octEncode(d); return map.R[Math.min(n - 1, Math.floor(u * n)) + n * Math.min(n - 1, Math.floor(v * n))]!; };
  const site = { seed: s.seed, key: s.key, ageMyr: s.ageMyr, meanR: map.meanR, front };
  const gas = craftGas({ ...site, swept: sweptGas(map) }), young = youngBodies({ ...site, massMsun: s.massMsun, qH: map.qH / 1e49, craft: gas });
  const balance = buildCraftMap(map, gas, tile, 64).balance;
  return { gas, young, walls: 1 - gas.share, light: balance * (1 - young.caught), rows: packCraft(gas, young) };
}

const xyz = (v: readonly number[]) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
export function packCraft(gas: CraftedGas, young: YoungBodies) {
  const rows = CraftRows.writeSome({ head: { pieces: gas.pieces.length, bodies: young.bodies.length } }, new Float32Array(4 * CRAFT_BLOCK)) as Float32Array<ArrayBuffer>;
  let first = 0;
  gas.pieces.forEach((p, k) => {
    PieceRows.write({ ball: { ...xyz(p.centre), reach: p.reach }, place: { ...xyz(p.phase), period: p.period }, form: { fold: p.fold, rough: p.rough, first, count: p.segments.length } }, rows, CraftRows.at.pieces + PieceRows.rows * k);
    for (const s of p.segments) CapRows.write({ a: { ...xyz(s.a), radius: s.ra }, b: { ...xyz(s.b), radius: s.rb }, gas: { a: s.na, b: s.nb } }, rows, CraftRows.at.caps + CapRows.rows * first++);
  });
  young.bodies.forEach((b, k) => BodyRows.write({ place: { ...xyz(b.at), size: b.size }, axis: { ...xyz(b.axis), kind: b.kind },
    look: { light: b.light / youngUnit(b.kind, b.seed, b.shape), seed: b.seed, shape: b.shape, from: YOUNG_SHOW[b.kind]![0] } }, rows, CraftRows.at.bodies + BodyRows.rows * k));
  return rows;
}
