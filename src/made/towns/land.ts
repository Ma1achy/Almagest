/** Land of three regions of a made world as cloud/planet-climate solved it (site.ts, 256 cells): a minute's work each, kept in few bits. Heights to a centimetre or two, drained area to a six-thousandth of a doubling. */
import { heldFile, type HeldFile } from '../../engine/wasm';

/** Cells along a square; half widths of the three squares, m, the widest first: what a town and its hills are seen by. */
const N = 768, HALF = [40000, 11500, 3000] as const, HEAD = 32;
const FILES: Readonly<Record<string, HeldFile>> = {
  bay: heldFile('land of the bay', () => new URL('./bay.bin', import.meta.url)),
  dryvale: heldFile('land of the dry valley', () => new URL('./dryvale.bin', import.meta.url)),
  wethills: heldFile('land of the wet hills', () => new URL('./wethills.bin', import.meta.url)),
};
export interface Square { half: number; h: Float32Array; /** Twofold logarithm of the drained area, m2; of the middle square only. */ a: Float32Array; w: Float32Array; ice: Float32Array }
export function landIn(name: string): { n: number; p: Square[] } {
  const file = FILES[name]; if (!file) throw new Error(`No land '${name}' is kept`);
  const b = file.bytes(), head = new Float32Array(b, 0, HEAD / 4), c = N * N, none = new Float32Array(c), field = (k: number) => Float32Array.from(new Uint16Array(b, HEAD + 2 * c * k, c), v => head[2 * k]! + v * head[2 * k + 1]!);
  return { n: N, p: [{ half: HALF[0], h: field(0), a: none, w: none, ice: none }, { half: HALF[1], h: field(1), a: field(2), w: none, ice: none }, { half: HALF[2], h: field(3), a: none, w: none, ice: none }] };
}
