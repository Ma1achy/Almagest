import { CELLS, STORE, direction, nodeAt, texelM } from '../../../core/math/geometry/cube';
import { dot, type Vector3 } from '../../../core/math/vec';
import { EAST, NORTH, PLACE } from '../../../makers/land/terrain/landforms/scene';
import laws from '../../../makers/land/terrain/patterns/chip/sheet.gen.json';
import type { TileAt } from '../../../universe/address/place-key';

export const SHEET_GROUP = 64;
const NODES = 5, NODE_CELLS = 17, FIRST_CELL = -2;
export const PLACE_BYTES = 32 + 16 * NODES ** 2;

// source: OURS, four octaves under a texel, where rock and rubble of the designs have most of their slopes
export const NARROW = 1 / 16;
// source: OURS, the corners of the page's own squares, which the pages beside it read alike
export const APART = CELLS / 4, ACROSS = CELLS / APART + 1;

export interface SheetPoint { readonly x: number; readonly y: number; readonly width: number }
export const TEXEL_POINTS: readonly SheetPoint[] = Array.from({ length: STORE * STORE }, (_, n) => ({ x: n % STORE - 1, y: Math.floor(n / STORE) - 1, width: 1 }));
export const SLOPE_POINTS: readonly SheetPoint[] = Array.from({ length: (ACROSS + 2) ** 2 }, (_, n) => {
  const x = (n % (ACROSS + 2) - 1) * APART, y = (Math.floor(n / (ACROSS + 2)) - 1) * APART;
  return [NARROW, 1].flatMap(width => [{ x, y, width }, { x: x + width, y, width }, { x, y: y + width, width }]);
}).flat();
export const STORE_POINTS = TEXEL_POINTS.length;
const POINTS = [...TEXEL_POINTS, ...SLOPE_POINTS];
export const SHEET_POINTS = POINTS.length;
export const pointWords = (): Float32Array<ArrayBuffer> => Float32Array.from(POINTS.flatMap(({ x, y, width }) => [x, y, width, 0]));

interface SheetSite { readonly finestM: number; readonly steep: number; readonly radiusM?: number }
interface SheetLaw { readonly liftM: number; readonly lines: Readonly<Record<string, string>>; readonly sites: Readonly<Record<string, SheetSite>> }
const LAWS: Readonly<Record<string, SheetLaw>> = laws;
const lawBySite = new Map(Object.entries(LAWS).flatMap(([law, { sites }]) => Object.keys(sites).map(site => [site, law] as const)));
export const linesOfLaw = (law: string) => LAWS[law]?.lines;
export const sheetLaw = (site: string): string | undefined => lawBySite.get(site);
// source: OURS, a number of 32 bits holds a place to a 256th of a texel within so many of them from the middle of the land
const REACH_TEXELS = 2 ** 15;
export function sheetHolds(radiusM: number, { face, level, i, j }: TileAt): boolean {
  return [0, 1, 2, 3].every(q => {
    const d = direction(face, nodeAt(level, CELLS * (i + (q & 1))), nodeAt(level, CELLS * (j + (q >> 1))));
    return dot(d, PLACE) > 0 && Math.hypot(dot(d, EAST), dot(d, NORTH)) * radiusM < REACH_TEXELS * texelM(radiusM, level);
  });
}
export interface SheetAsk extends TileAt { readonly site: string; readonly radiusM: number }

export function placeWords({ site, radiusM, face, level, i, j }: SheetAsk, first = 0, count = SHEET_POINTS): ArrayBuffer {
  const out = new ArrayBuffer(PLACE_BYTES), floats = new Float32Array(out);
  const { finestM, steep } = LAWS[lawBySite.get(site)!]!.sites[site]!;
  const spot = (x: number, y: number) => {
    const d: Vector3 = direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
    return [dot(d, EAST) * radiusM, dot(d, NORTH) * radiusM] as const;
  };
  const at = (n: number) => FIRST_CELL + NODE_CELLS * n, [eastM, northM] = spot(CELLS / 2, CELLS / 2);
  floats.set([eastM, northM, texelM(radiusM, level), finestM, steep]);
  new Uint32Array(out).set([first, count], 5);
  for (let n = 0; n < NODES ** 2; n++) {
    const [x, y] = spot(at(n % NODES), at(Math.floor(n / NODES)));
    floats.set([x - eastM, y - northM], 8 + 4 * n);
  }
  return out;
}

export interface SheetRead { heightM(n: number): number; lost(n: number): number; wet(n: number): number; paint(n: number): number }
export function sheetOf(made: ArrayBuffer, site: string): SheetRead {
  const floats = new Float32Array(made), words = new Uint32Array(made), { liftM } = LAWS[lawBySite.get(site)!]!;
  return { heightM: n => floats[4 * n]! + liftM, lost: n => floats[4 * n + 1]!, wet: n => floats[4 * n + 2]!, paint: n => words[4 * n + 3]! };
}
