/**
 * The first engine's line work made ready for the card: its strokes as ribbons of the owner's scans, their beads and spurs as marks of their own, and the pen lines of its dust.
 * What there is comes from engine/drawn/lines/galaxy/scene.ts; how it is laid out here is kernels/ribbons.ts of the first engine, with its numbers. The first engine measured a stroke on the page; here it is
 * measured in space, at the camera's distance, so that turning the galaxy changes no stroke.
 */
import type { FirstScene, Hatch, Ribbon } from '../lines/galaxy/scene';
import { limbAlphas } from '../lines/galaxy/shells';
import type { StrokesMeta } from '../lines/strokes';
import type { VectorSheet } from '../lines/vector';
export type { StrokesMeta };

/** What a mode's arms are drawn with unless told: ink and chalk take the owner's own strokes. */
export const linesOf = (mode: string, lines?: 'grown' | 'scans') => lines ?? (mode === 'ink' || mode === 'chalk' ? 'scans' : 'grown');
/** The first engine's pen on its page of 800, where a unit of the galaxy is 84 wide at zoom 1. */
export const PEN = 2.4, PAGE = 800, UNIT = 84;
/** Pen lines of the dust: thinner, and flat (engine/drawn/lines/galaxy/lanes.ts). */
export const HATCH = { pen: .38, flat: .28 } as const;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Height of a stroke's cell on a page of 800: its ink is `thick` of the cell's 64. */
export const cellHeight = (w: number, thick: number, h = 64) => clamp(PEN * w * h / thick, 6, 90);
/** How often a row repeats along a curve this long. A row is laid out at its own shape and may stretch by 1.4. */
export const repeats = (long: number, cell: number, meta: { w: number; h: number }) => Math.max(1, Math.round(long / (meta.w * cell / meta.h * 1.4)));
/** Pressure falls towards the tip. */
export const taper = (s: { taper: boolean }, f: number) => s.taper ? 1.1 - .45 * f : 1;
/** Rows made of beads, spurs, dots: each piece is a mark of its own and the row itself is not laid. */
export const beaded = (s: Ribbon, meta: StrokesMeta) => !s.stretch && !!meta.pieces[s.k]?.length;
/** Strokes that draw the galaxy's own starlight, which a tipped disc loses (the first engine's DIM_ROLES). A stroke carried to another place in a scene keeps all of it. */
export const fades = (s: Ribbon) => !s.thin && ['arm', 'arm-piece', 'arm-fibre', 'spur', 'ring', 'bar', 'edge-on', 'outline'].includes(s.role);
/** What drawn arms take the place of. */
export const armLine = (s: Ribbon) => s.role === 'arm' || s.role === 'arm-piece' || s.role === 'arm-fibre' || s.role === 'spur';
/** Way along a curve in space, at each of its points. */
export const lengths = (at: Float32Array) => { const run = [0]; for (let i = 3; i < at.length; i += 3) run.push(run.at(-1)! + Math.hypot(at[i]! - at[i - 3]!, at[i + 1]! - at[i - 2]!, at[i + 2]! - at[i - 1]!)); return run; };
/** How strong a stroke is for an eye far off in the direction `to`. */
export const strength = (s: Ribbon, to: ArrayLike<number>) => s.limb ? limbAlphas(s.limb.pts, Array.from(to))[s.limb.q]! : s.a;
/** Arms first, so that they can be left out. */
export const allRibbons = (f: FirstScene, arms = true) => [...arms ? f.ribbons.filter(armLine) : [], ...f.ribbons.filter(s => !armLine(s))];

/** Pieces for the card, 24 numbers each; how often a row repeats is worked out there. */
export function ribbonRows(list: readonly Ribbon[], meta: StrokesMeta): Float32Array<ArrayBuffer> {
  const out: number[] = [];
  for (const s of list) { if (beaded(s, meta)) continue; const m = s.at.length / 3, at = (i: number) => { const j = 3 * clamp(i, 0, m - 1); return [s.at[j]!, s.at[j + 1]!, s.at[j + 2]!]; }, run = lengths(s.at), long = run[m - 1]! || 1, cell = cellHeight(s.w, meta.thick[s.k] ?? 10, meta.h) / PAGE;
    for (let i = 0; i + 1 < m; i++) { const f = run[i]! / long, g = run[i + 1]! / long; out.push(...at(i), cell * taper(s, f) * (s.thin?.[i] ?? 1), ...at(i + 1), cell * taper(s, g) * (s.thin?.[i + 1] ?? 1), ...at(i - 1), s.k, ...at(i + 2), s.a, f, g, long, cell, Number(s.stretch), Number(fades(s)), 0, 0); } }
  return Float32Array.from(out);
}
/** Edges of shells among the rows above: their strength goes with the eye. `seen` gives what has to be written again, or nothing. */
export interface Limbs { seen(to: ArrayLike<number>): { at: number; rows: Float32Array<ArrayBuffer> } | undefined }
export function limbsOf(list: readonly Ribbon[], meta: StrokesMeta, rows: Float32Array): Limbs | undefined {
  const found: { s: Ribbon; from: number; n: number }[] = []; let row = 0; for (const s of list) { if (beaded(s, meta)) continue; const n = s.at.length / 3 - 1; if (s.limb) found.push({ s, from: row, n }); row += n; } if (!found.length) return;
  const first = found[0]!.from, part = rows.slice(24 * first, 24 * (found.at(-1)!.from + found.at(-1)!.n)); let was = '';
  return { seen(to) { const now = found.map(q => strength(q.s, to)), key = now.map(v => v.toFixed(3)).join(); if (key === was) return; was = key; found.forEach((q, i) => { for (let k = 0; k < q.n; k++) part[24 * (q.from - first + k) + 15] = now[i]!; }); return { at: 96 * first, rows: part }; } };
}
/** One bead or spur: where it is and which way its stroke runs there, how far beside it, its size (shares of the page's short side), its drawing and strength. */
export interface Bead { at: readonly number[]; to: readonly number[]; off: number; size: number; tile: number; a: number; fades: boolean }
/** `unitOnPage`: a unit of the galaxy at the camera's distance, on a page of 800. */
export function beads(list: readonly Ribbon[], meta: StrokesMeta, unitOnPage: number): Bead[] {
  const out: Bead[] = [];
  for (const s of list) { if (!beaded(s, meta)) continue; const run = lengths(s.at), m = run.length, long = run[m - 1]! || 1, cell = cellHeight(s.w, meta.thick[s.k] ?? 10, meta.h), kpx = cell / meta.h, n = repeats(long * unitOnPage, cell, meta); let j = 1;
    for (let rep = 0; rep < n; rep++) for (const [x, y, size, tile] of [...meta.pieces[s.k]!].sort((a, b) => a[0]! - b[0]!) as [number, number, number, number][]) { const way = (rep + x / meta.w) / n * long; while (j < m - 1 && run[j]! < way) j++; const f = (way - run[j - 1]!) / (run[j]! - run[j - 1]! || 1), p = (i: number) => s.at.subarray(3 * i, 3 * i + 3), a = p(j - 1), b = p(j), t = taper(s, way / long) * (s.thin?.[j] ?? 1);
      out.push({ at: [0, 1, 2].map(c => a[c]! + (b[c]! - a[c]!) * f), to: [0, 1, 2].map(c => a[c]! + (b[c]! - a[c]!) * (f + 1)), off: (y - meta.h / 2) * kpx * t / PAGE, size: size * kpx * t / PAGE, tile, a: s.a, fades: fades(s) }); } }
  return out;
}
/** How often each beaded row repeats now: when this changes, the beads are laid anew. */
export const beadKey = (list: readonly Ribbon[], meta: StrokesMeta, unitOnPage: number) => list.filter(s => beaded(s, meta)).map(s => repeats(lengths(s.at).at(-1)! * unitOnPage, cellHeight(s.w, meta.thick[s.k] ?? 10, meta.h), meta)).join();
export const beadRows = (list: readonly Bead[]) => Float32Array.from(list.flatMap(b => [...b.at, b.off, ...b.to, b.size, b.tile, b.a, Number(b.fades), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));

/** The lines of a pen drawing in its own square, and its dots and blobs as short thick ones: ends, and half the thickness as a share of the hatch's length (0: the pen's own). */
export function penLines(sheet: VectorSheet, tile: number): number[][] {
  const v = sheet.vec[tile], out: number[][] = []; if (!v) return out;
  for (const l of v.l) for (let i = 2; i < l.length; i += 2) out.push([l[i - 2]!, l[i - 1]!, l[i]!, l[i + 1]!, 0]);
  for (const [x, y, r] of v.d) out.push([x!, y!, x!, y!, r!]);
  for (const [x, y, rx, ry, t = 0] of v.b) { const c = Math.cos(t) * Math.max(0, rx! - ry!), s = Math.sin(t) * Math.max(0, rx! - ry!); out.push([x! - c, y! - s, x! + c, y! + s, Math.min(rx!, ry!)]); }
  return out;
}
export function hatchRows(list: readonly Hatch[], sheet: VectorSheet): Float32Array<ArrayBuffer> {
  return Float32Array.from(list.flatMap(h => penLines(sheet, h.tile).flatMap(([x0, y0, x1, y1, r]) => [...h.a, h.offN, ...h.b, h.offY, Math.cos(h.dAng), Math.sin(h.dAng), h.offF, h.len, x0!, y0!, x1!, y1!, r!, 0, 0, 0, 0, 0, 0, 0])));
}
