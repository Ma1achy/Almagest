const FOAM_CELLS = 512;
const HIGH_M = [400, 1600, 6400];
type Page = readonly [x: number, y: number, half: number];

export interface Levels { from: number; step: number; winds: number; of: Float32Array }
export const levelsOf = (b: ArrayBuffer): Levels => { const f = new Float32Array(b); return { from: f[0]!, step: f[1]!, winds: f[2]!, of: f.subarray(6) }; };
export function foamRows(l: Levels, sg: number, wind: number, way: readonly [number, number], seconds: number, pages: readonly Page[] | null, tall: number): Float32Array<ArrayBuffer> {
  const o = new Float32Array(4 * 46), row = Math.min(Math.max((wind - 5) / 4, 0), 1), kinds = pages?.length === HIGH_M.length ? [4, 5, 6] : [0, 1, 2, 3], x = Math.min(Math.max((wind - l.from) / l.step, 0), l.winds - 1.001), i = Math.floor(x), f = x - i;
  o.set([sg, row * row * (3 - 2 * row), wind, pages ? 2 : 1, ...way, seconds, FOAM_CELLS]); pages?.forEach((p, k) => o.set(p, 8 + 4 * k)); o[23] = tall;
  kinds.forEach((kind, k) => { for (let s = 0; s < 32; s++) { const at = (w: number) => l.of[(w * 7 + kind) * 32 + s]!; o[24 + 32 * k + s] = sg * (at(i) * (1 - f) + at(i + 1) * f); } });
  o.set(l.of.subarray(l.winds * 7 * 32, l.winds * 7 * 32 + 32), 24 + 128); return o;
}
