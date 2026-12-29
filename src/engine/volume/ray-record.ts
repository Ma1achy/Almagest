import { VtPrimKind } from './layout';

export const RAY = {
  requested: 0, systems: 1, cause: 2, causeSlot: 3, kernel: 4, stop: 5,
  steps: 6, empty: 7, samples: 8, cells: 9, deepest: 10, clouds: 11, regions: 12, shells: 13,
  nebulae: 14, clusters: 15, sums: 16, screens: 17, levels: 18, endU: 19, tau: 20, transmission: 21, light: 24,
} as const;
export const RAY_WORDS = RAY.light + 3;
export const HEADER_WORDS = 10;
export const EVENT_WORDS = 12;
export const KERNEL = ['Skipped', 'ks_light', 'ks_dense1', 'ks_denseN', 'ks_prim', 'main', 'cl_build'];
export const STOP = ['No ray', 'Left the volume', 'Opaque', 'Step limit', 'Span limit', 'No progress', 'Hidden', 'Disabled'];
export const PRIM = Object.fromEntries(Object.entries(VtPrimKind).map(([name, id]) => [id, name]));

export interface MarchRows {
  width: number;
  height: number;
  firstRow: number;
  words: Uint32Array;
  times: RowTime[];
}
export interface RowTime {
  firstRow: number;
  kernel: string;
  ms: number | null;
}

export function rayAt(data: MarchRows, x: number, y: number) {
  const at = RAY_WORDS * ((y - data.firstRow) * data.width + x);
  const u = data.words.subarray(at, at + RAY_WORDS);
  const f = new Float32Array(u.buffer, u.byteOffset, u.length);
  const kind = u[RAY.cause]!;
  return {
    x, y, kernel: KERNEL[u[RAY.kernel]!], requested: KERNEL[u[RAY.requested]!], systems: u[RAY.systems]!,
    cause: kind ? { kind: PRIM[kind], slot: u[RAY.causeSlot]! } : null,
    stop: STOP[u[RAY.stop]!], steps: u[RAY.steps]!, empty: u[RAY.empty]!, samples: u[RAY.samples]!,
    cells: u[RAY.cells]!, levels: u[RAY.levels]!, deepest: u[RAY.cells] ? u[RAY.deepest]! : null,
    clouds: u[RAY.clouds]!, regions: u[RAY.regions]!, shells: u[RAY.shells]!, nebulae: u[RAY.nebulae]!,
    clusters: u[RAY.clusters]!, sums: u[RAY.sums]!, screens: u[RAY.screens]!,
    endU: f[RAY.endU]!, tau: f[RAY.tau]!, transmission: [...f.slice(RAY.transmission, RAY.light)], light: [...f.slice(RAY.light)],
  };
}

export function eventsOf(words: Uint32Array, count: number) {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length);
  const spans: { fromU: number; toU: number; steps: number; tau: number; light: number[];
    cells: { system: number; node: number; level: number; cell: number[] }[];
    reads: { kind: string; system: number; slot: number; centreLocal: number[]; number?: number }[] }[] = [];
  const signed = (i: number) => words[i]! | 0;
  for (let i = 0; i < Math.min(count * EVENT_WORDS, words.length); i += EVENT_WORDS) {
    const tag = words[i]!;
    if (tag === 1) {
      spans.push({ fromU: f[i + 1]!, toU: f[i + 2]!, steps: words[i + 3]!, tau: f[i + 4]!,
        light: [...f.slice(i + 5, i + 8)], cells: [], reads: [] });
    } else if (tag === 2) {
      spans.at(-1)!.cells.push({ system: words[i + 1]!, node: words[i + 2]!, level: signed(i + 3),
        cell: [signed(i + 4), signed(i + 5), signed(i + 6)] });
    } else if (tag === 3) {
      const kind = words[i + 1]!;
      spans.at(-1)!.reads.push({ kind: PRIM[kind]!, system: words[i + 2]!, slot: words[i + 3]!,
        centreLocal: [...f.slice(i + 4, i + 7)],
        ...([VtPrimKind.HII, VtPrimKind.SHELL, VtPrimKind.PN].some(k => k === kind) ? { number: f[i + 7]! } : {}) });
    }
  }
  return { spans, truncated: count * EVENT_WORDS > words.length };
}
