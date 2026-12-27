

export interface PageKey { face: number; level: number; i: number; j: number }
/** One baked page: 67 x 67 (one texel before, two after), heights in metres from `mid`, slope variance left out, square root of reflectance, roughness over 0.5. */
export interface BakedPage extends PageKey { mid: number; lo: number; hi: number; high: Uint16Array; look: Uint8Array }
export interface SolidLook { /** highest ground, km */ top: number; /** pixels a texel */ detail: number; finest: number; soil: boolean; surge: number; width: number;   star: number;   sea: boolean }
export type SolidSources = Record<'solid-start' | 'solid-trace' | 'solid-seen', string>;
export const TILE = 68, PAGE = 67, ROW = 30, ATLAS = 2048, JOBS = 8, ASKS = 8192;
export const keyOf = (k: PageKey) => `${k.face}/${k.level}/${k.i}/${k.j}`;
export function withParents(keys: PageKey[]): PageKey[] {
  const m = new Map<string, PageKey>(); for (let k of keys) for (;;) { const id = keyOf(k); if (m.has(id)) break; m.set(id, k); if (k.level < 2) break; k = { face: k.face, level: k.level - 1, i: k.i >> 1, j: k.j >> 1 }; } return [...m.values()].sort((a, b) => a.level - b.level);
}
export function wanted(data: Uint32Array): PageKey[] {
  const n = Math.min(data[0]!, ASKS), m = new Map<string, { k: PageKey; n: number }>(); for (let q = 0; q < n; q++) { const a = data[8 + q * 2]!, b = data[9 + q * 2]!, k = { face: a >>> 25, level: b >>> 25, i: a & 0x1ffffff, j: b & 0x1ffffff }, id = keyOf(k), e = m.get(id); if (e) e.n++; else m.set(id, { k, n: 1 }); }
  return withParents([...m.values()].sort((x, y) => x.k.level - y.k.level || y.n - x.n).map(x => x.k));
}
