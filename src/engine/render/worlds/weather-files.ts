import { type Result } from '../../../core/result';
import { type FileFault } from '../../../core/loading/held-file';
export interface Files { air: () => Promise<Result<ArrayBuffer, FileFault>>; state?: () => Promise<Result<ArrayBuffer, FileFault>> }

// source: export_air.py
export const BANDS_UM: readonly number[] = Array.from({ length: 10 }, (_, i) => 0.39 + 0.31 * i / 9);
export function bandShares(list: readonly (readonly [um: number, weight: number])[], z = 0): number[] {
  const o = new Array<number>(10).fill(0), all = list.reduce((s, [, w]) => s + w, 0); if (!(all > 0)) return o;
  for (const [um, w] of list) { const x = Math.min(Math.max((um / (1 + z) - BANDS_UM[0]!) / 0.31 * 9, 0), 9), i = Math.min(Math.floor(x), 8); o[i]! += w / all * (1 - x + i); o[i + 1]! += w / all * (x - i); }
  return o;
}

export const MAP = [512, 256] as const;
