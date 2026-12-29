/**
 * Crafted gas of the regions that hold a front map: chosen and packed here, on
 * first need, for crafted-gas.wgsl. Each atlas cell owns one block of rows at
 * the end of vt_tables, so memory is fixed: CRAFT_BLOCK rows of 16 bytes a cell.
 */
import { craftGas, CRAFT_PIECES, CRAFT_SEGMENTS, hasCrafted, sweptGas, type CraftedGas, type TileRead, type V3 } from '../physics/nebular/crafted';
import { buildCraftMap } from '../physics/nebular/crafted-front';
import { buildFrontMap, octEncode, type FrontSource, type GasDensity } from '../physics/nebular/front';
import { youngBodies, youngUnit, YOUNG_MAX, YOUNG_SHOW, type YoungBodies } from '../physics/nebular/young';

const CAPS = 1 + 3 * CRAFT_PIECES, BODIES = CAPS + 3 * CRAFT_SEGMENTS;
/** Rows of one block (crafted-gas.wgsl). */
export const CRAFT_BLOCK = BODIES + 3 * YOUNG_MAX;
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

export function packCraft(gas: CraftedGas, young: YoungBodies) {
  const rows = new Float32Array(4 * CRAFT_BLOCK), put = (row: number, ...v: number[]) => rows.set(v, 4 * row);
  put(0, gas.pieces.length, young.bodies.length);
  let first = 0;
  gas.pieces.forEach((p, k) => {
    put(1 + 3 * k, ...p.centre, p.reach);
    put(2 + 3 * k, ...p.phase, p.period);
    put(3 + 3 * k, p.fold, p.rough, first, p.segments.length);
    for (const s of p.segments) { const o = CAPS + 3 * first++; put(o, ...s.a, s.ra); put(o + 1, ...s.b, s.rb); put(o + 2, s.na, s.nb); }
  });
  young.bodies.forEach((b, k) => {
    const o = BODIES + 3 * k;
    put(o, ...b.at, b.size); put(o + 1, ...b.axis, b.kind); put(o + 2, b.light / youngUnit(b.kind, b.seed, b.shape), b.seed, b.shape, YOUNG_SHOW[b.kind]![0]);
  });
  return rows;
}
