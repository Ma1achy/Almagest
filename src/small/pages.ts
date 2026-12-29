/** The makers of pages, off the page's thread: the one place that knows which old program draws which stage. */
import type { JobSource } from '../engine/jobs';
import { branch, type Branch } from './branch';
import { inIce } from './bacterium';
import { seats } from './cell';
import { LADDERS, STEP, type Page } from './ladder';
import { againstLight, frozen, membrane, metal, plastid, skin } from './leaf';
import { pond } from './pond';
import type { Picture, Window } from './scope';

const MAKERS: Readonly<Record<string, (w: Window) => Picture>> = { against: againstLight, dic: w => skin(w, 'dic'), glow: w => skin(w, 'glow'), plastid, frozen, membrane, metal, pond, ice: inIce };
/** The page's window in the maker's own lengths. */
export function windowOf(p: Page): Window {
  const s = LADDERS[p.thing].stages.find(s => s.id === p.stage)!, c = Math.cos(s.turn), n = Math.sin(s.turn), round = (x: number) => Math.round(x / (p.field / s.unit) * 1e8) * (p.field / s.unit) / 1e8;
  return { field: p.field / s.unit, w: p.w, h: p.h, cx: round((p.x * c + p.y * n) / s.unit + s.at[0]), cy: round((p.y * c - p.x * n) / s.unit + s.at[1]) };
}
/** `rgba`: as shown on a screen, and the share of the pixel that is the thing. `tone`: mean and spread, 0 to 255, of the whole and of the middle that the next key page covers (clip.py, frames). */
export interface MadePage { rgba: Uint8Array<ArrayBuffer>; tone: Float32Array<ArrayBuffer> }
export function makePage(p: Page): MadePage {
  const { a, cover } = MAKERS[p.stage]!(windowOf(p)), n = p.w * p.h, rgba = new Uint8Array(4 * n), tone = new Float32Array(12);
  for (let i = 0; i < n; i++) { for (let b = 0; b < 3; b++) rgba[4 * i + b] = Math.min(Math.max(a[3 * i + b]!, 0), 1) * 255 + 0.5; rgba[4 * i + 3] = cover ? cover[i]! * 255 + 0.5 : 255; }
  const nw = Math.round(p.w / STEP), nh = Math.round(p.h / STEP), X = (p.w - nw) >> 1, Y = (p.h - nh) >> 1;
  [[0, 0, p.w, p.h], [X, Y, nw, nh]].forEach(([x0, y0, w, h], k) => {
    for (let b = 0; b < 3; b++) { let s = 0, q = 0; for (let y = y0!; y < y0! + h!; y++) for (let x = x0!; x < x0! + w!; x++) { const v = rgba[4 * (y * p.w + x) + b]!; s += v; q += v * v; } const m = s / (w! * h!); tone[6 * k + b] = m; tone[6 * k + 3 + b] = Math.sqrt(Math.max(q / (w! * h!) - m * m, 0)); }
  });
  return { rgba, tone };
}
/** Asked through the engine's one queue. What is made is kept between visits. */
export const smallWork: JobSource & { jobs: { page: { estimateMs: number; keep: string; run(p: Page): MadePage }; seats: { estimateMs: number; keep: string; run(p: { seed: number }): ReturnType<typeof seats> }; tree: { estimateMs: number; run(p: { highM: number }): Branch } } } = {
  id: 'small', jobs: { page: { estimateMs: 4000, keep: 'small pages 1', run: makePage }, seats: { estimateMs: 2000, keep: 'small seats 1', run: p => seats(130, p.seed) }, tree: { estimateMs: 600, run: branch } },
};
