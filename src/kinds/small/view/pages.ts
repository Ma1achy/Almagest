/** The makers of pages, off the page's thread: the one place that knows which old program draws which stage. */
import type { JobSource } from '../../../engine/jobs';
import { branch, type Branch } from '../branch';
import { inIce } from '../cell/bacterium';
import { seats } from '../cell';
import { LADDERS, STEP, type Page } from '../ladder';
import { againstLight, frozen, membrane, metal, plastid, skin } from '../leaf';
import { charge, felt } from '../cell/crystal';
import { pond } from '../ground/pond';
import { salt, water } from '../ground/brine';
import { laidHide } from '../hide';
import { chains, glassSkin, leaves, section, silicon, sliceLight } from '../ground/kiln';
import { onGlass, openWater, phage, plankton } from '../ground/sea';
import { OLD_BED, lay, type Bed } from '../sand';
import type { Picture, Window } from './scope';
import { poolOf, type Pool, type RoomName } from '../cell/swarm';

const MAKERS: Readonly<Record<string, (w: Window, bed: Bed) => Picture>> = {
  against: w => againstLight(w), dic: w => skin(w, 'dic'), glow: w => skin(w, 'glow'), plastid: w => plastid(w), frozen: w => frozen(w), membrane: w => membrane(w), metal: w => metal(w), pond: w => pond(w, 'dark', true), ice: w => inIce(w), felt, charge,
  sunlit: w => openWater(w), grazer: w => plankton(w, 'grazer', true), pasture: w => plankton(w, 'pasture', true), box: w => plankton(w, 'box', true), glass: w => onGlass(w), stain: w => phage(w), salt: w => salt(w), water: w => water(w),
  smoke: w => glassSkin(w), slice: w => sliceLight(w), section: w => section(w), leaves: w => leaves(w), chains: w => chains(w), silicon: w => silicon(w),
};
/** The page's window in the maker's own lengths. */
export function windowOf(p: Page): Window {
  const s = LADDERS[p.thing].stages.find(s => s.id === p.stage)!, c = Math.cos(s.turn), n = Math.sin(s.turn), round = (x: number) => Math.round(x / (p.field / s.unit) * 1e8) * (p.field / s.unit) / 1e8;
  return { field: p.field / s.unit, w: p.w, h: p.h, cx: round((p.x * c + p.y * n) / s.unit + s.at[0]), cy: round((p.y * c - p.x * n) / s.unit + s.at[1]) };
}
/** `rgba`: as shown on a screen, and the share of the pixel that is the thing. `tone`: mean and spread, 0 to 255, of the whole and of the middle that the next key page covers (clip.py, frames). */
export interface MadePage { rgba: Uint8Array<ArrayBuffer>; tone: Float32Array<ArrayBuffer> }
export function makePage(p: Page): MadePage {
  const { a, cover } = MAKERS[p.stage]!(windowOf(p), p.bed ?? OLD_BED), n = p.w * p.h, rgba = new Uint8Array(4 * n), tone = new Float32Array(12);
  for (let i = 0; i < n; i++) { for (let b = 0; b < 3; b++) rgba[4 * i + b] = Math.min(Math.max(a[3 * i + b]!, 0), 1) * 255 + 0.5; rgba[4 * i + 3] = cover ? cover[i]! * 255 + 0.5 : 255; }
  const nw = Math.round(p.w / STEP), nh = Math.round(p.h / STEP), X = (p.w - nw) >> 1, Y = (p.h - nh) >> 1;
  [[0, 0, p.w, p.h], [X, Y, nw, nh]].forEach(([x0, y0, w, h], k) => {
    for (let b = 0; b < 3; b++) { let s = 0, q = 0; for (let y = y0!; y < y0! + h!; y++) for (let x = x0!; x < x0! + w!; x++) { const v = rgba[4 * (y * p.w + x) + b]!; s += v; q += v * v; } const m = s / (w! * h!); tone[6 * k + b] = m; tone[6 * k + 3 + b] = Math.sqrt(Math.max(q / (w! * h!) - m * m, 0)); }
  });
  return { rgba, tone };
}
/** The sand about a view for sand.wgsl, single numbers: middles and radii; the grains' own numbers; where each cell's list begins, then the lists. `shape`: the grid's corner, a cell's width, its cells each way, where the lists begin, and the way the top of our grain faces. */
export interface Laid { grains: Float32Array<ArrayBuffer>; ids: Int32Array<ArrayBuffer>; grid: Uint32Array<ArrayBuffer>; shape: Float32Array<ArrayBuffer> }
export function laid({ bed, field }: { bed: Bed; field: number }): Laid {
  const s = lay(bed, field), grid = new Uint32Array(s.from.length + s.list.length); grid.set(s.from); grid.set(s.list, s.from.length);
  return { grains: Float32Array.from(s.balls), ids: s.ids, grid, shape: Float32Array.from([...s.lo, s.cell, ...s.n, s.from.length, ...s.axis]) };
}
/** The bed is laid for views up to these widths, um: each reaches twice as far as the one before. */
export const bedFor = (um: number): number => Math.min(124800, 1950 * 2 ** Math.max(0, Math.ceil(Math.log2(um / 1950))));
/** Asked through the engine's one queue. What is made is kept between visits. */
export const smallWork: JobSource & { jobs: { page: { estimateMs: number; keep: string; run(p: Page): MadePage }; seats: { estimateMs: number; keep: string; run(p: { seed: number }): ReturnType<typeof seats> }; tree: { estimateMs: number; run(p: { highM: number }): Branch }; bed: { estimateMs: number; run(p: { bed: Bed; field: number }): Laid }; hide: { estimateMs: number; run(): ReturnType<typeof laidHide> }; swarm: { estimateMs: number; keep: string; run(p: { room: RoomName; px: number }): Pool } } } = {
  id: 'small', jobs: { page: { estimateMs: 4000, keep: 'small pages 2', run: makePage }, seats: { estimateMs: 2000, keep: 'small seats 1', run: p => seats(130, p.seed) }, tree: { estimateMs: 600, run: branch }, bed: { estimateMs: 4000, run: laid }, hide: { estimateMs: 200, run: () => laidHide() }, swarm: { estimateMs: 2000, keep: 'small swarm 1', run: poolOf } },
};
