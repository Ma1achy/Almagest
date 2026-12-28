import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Sheet } from '../../../src/engine/render/drawn/page';
import type { Texture } from '../../../src/engine/render/drawn/marks/paper';
import { pngBytes as cliPngBytes, readPng, writePng as cliWritePng } from '../../cli/png.mjs';

export { readPng };
export const ROOT = process.cwd();
export const pngBytes = (w: number, h: number, rgb: Uint8Array) => cliPngBytes(w, h, rgb, { channels: 3, level: 4 });
export const writePng = (path: string, w: number, h: number, rgb: Uint8Array) => cliWritePng(path, w, h, rgb, { channels: 3, level: 4 });
export function sheet(name: string, folder = 'assets/drawings/bitmap'): Sheet & { meta: Record<string, any> } {
  const dir = folder.startsWith('/') ? folder : join(ROOT, folder), meta = JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8')), png = readPng(join(dir, name + '.png'));
  const cellW = meta.w ?? meta.cell, cellH = meta.h ?? meta.cell, cols = meta.cols ?? 1, n = meta.n as number, levels = [{ w: cellW, h: cellH, data: new Uint8Array(cellW * cellH * n) }];
  for (let i = 0; i < n; i++) for (let y = 0; y < cellH; y++) for (let x = 0; x < cellW; x++) levels[0]!.data[(i * cellH + y) * cellW + x] = png.data[png.ch * (((Math.floor(i / cols) * cellH + y) * png.w) + i % cols * cellW + x) + png.ch - 1]!;
  while (levels.at(-1)!.w > 2 && levels.at(-1)!.h > 2) { const p = levels.at(-1)!, w = p.w >> 1, h = p.h >> 1, data = new Uint8Array(w * h * n);
    for (let i = 0; i < n; i++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (i * p.h + 2 * y) * p.w + 2 * x; data[(i * h + y) * w + x] = (p.data[o]! + p.data[o + 1]! + p.data[o + p.w]! + p.data[o + p.w + 1]! + 2) >> 2; }
    levels.push({ w, h, data }); }
  return { cellW, cellH, count: n, levels, meta };
}
export function paper(path = process.env.PAPER!): Texture { const p = readPng(path); if (p.ch !== 3) throw new Error('paper must be RGB'); return { w: p.w, h: p.h, rgb: p.data }; }
