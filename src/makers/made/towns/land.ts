import { unreadable, type FileFault } from '../../../core/held-file';
import { attempt, failed, type Result } from '../../../core/result';
// source: cloud/planet-climate site.ts (packed by tools/made/pack-land.ts)
import { heldFile, type HeldFile } from '../../../core/held-file';
import { unpackGrid } from './grid';

/** Cells along a square; the three squares, the widest first: half width and step, m. Beyond the middle one only hills are seen, to 31 km; of the drained area only what comes in at the edges counts. */
export const GRID_SIDE = 768, SQUARES = [{ half: 40000, step: 1 }, { half: 11500, step: 0.1 }, { half: 3000, step: 0.05 }] as const, AREA_STEP = 1 / 16, LEAST_AREA = 20;
const FILES: Readonly<Record<string, HeldFile>> = {
  bay: heldFile('land of the bay', () => new URL('./bay.bin', import.meta.url)),
  dryvale: heldFile('land of the dry valley', () => new URL('./dryvale.bin', import.meta.url)),
  wethills: heldFile('land of the wet hills', () => new URL('./wethills.bin', import.meta.url)),
};
export interface Square { half: number; h: Float32Array; /** Twofold logarithm of the drained area, m2, no less than LEAST_AREA; of the middle square only. */ a: Float32Array; w: Float32Array; ice: Float32Array }
export function landOf(b: ArrayBuffer): { n: number; p: Square[] } {
  const long = new Uint32Array(b, 0, 4), none = new Float32Array(GRID_SIDE * GRID_SIDE); let at = 16;
  const field = (k: number, step: number) => { const v = unpackGrid(new Uint8Array(b, at, long[k]!), GRID_SIDE, GRID_SIDE); at += long[k]!; return Float32Array.from(v, x => x * step); }, h = SQUARES.map((s, k) => field(k, s.step)), a = field(3, AREA_STEP);
  return { n: GRID_SIDE, p: SQUARES.map(({ half }, k) => ({ half, h: h[k]!, a: k === 1 ? a : none, w: none, ice: none })) };
}
export function landIn(name: string): Result<ReturnType<typeof landOf>, FileFault | { kind: 'land'; name: string; message: string }> {
  const file = Object.hasOwn(FILES, name) && FILES[name];
  if (!file) return failed({ kind: 'land', name, message: `No land '${name}' is kept` });
  const bytes = file.bytes();
  return bytes.ok ? attempt(() => landOf(bytes.value), unreadable(name)) : bytes;
}
