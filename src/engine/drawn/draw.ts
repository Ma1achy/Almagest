/** The drawn stage on the processor: the twin of stage.ts and its shaders, step for step. Tests and offline pictures use it. */
import type { DrawnScene } from './placement/anchors';
import { unit } from './placement/chance';
import { FIRST } from './lines/dots';
import type { Vec3 } from './lines/curves';
import { rgbOf, type Pen, type Placed as Sketched, type Stamp } from './lines/galaxy/placed';
import type { FirstScene } from './lines/galaxy/scene';
import { broad, dryFor, settle, side as stick } from './marks/dry';
import type { Hand } from './placement/grow';
import { byHand } from './hand';
import { InkPage, type Rgb, type Sheet } from './page';
import type { Picture } from './marks/paint';
import type { Mode } from './marks/paper';
import type { VectorSheet } from './lines/vector';
import { HATCH, PAGE, PEN, UNIT, allRibbons, beaded, beads, cellHeight, fades, lengths, linesOf, penLines, repeats, taper, type StrokesMeta, strength } from './marks/ribbon';
import { Cells, DOTS, coverOf, dotted, grown } from './marks/tone';

export interface Drawings { dots: Sheet & { /** Longest side of each dot over its cell. */ fill: number[] }; stars: Sheet; hand?: Hand; /** The first engine's sheets: the owner's long strokes, their beads and spurs, and pen lines. */ first?: { strokes: Sheet & { meta: StrokesMeta }; pieces: Sheet; knots: Sheet; cores: Sheet; /** The first engine's stars, for the images in a drawn lens. */ sparks: Sheet; penlines: VectorSheet } }
export interface Ask { mode: Mode; pen: number; colour: boolean; /** Share of the owner's own drawings among the dots; the rest are grown. */ own: number; wobble: number; /** The owner's whole drawings on top (stage.ts). */ sketch?: 'arms' | 'whole' | 'envelope'; crossing?: 'trail' | 'cosmic' | 'ghost'; /** The deep field in this view (engine/drawn/lines/galaxy/scene.ts FirstSky), or a page of the first engine (engine/drawn/lines/page/picture.ts), which is a picture by itself: then `alone`. */ alone?: boolean; sky?: Sketched; /** `first`: the first engine's dots, a fixed number by chance (engine/drawn/lines/dots.ts). */ dots?: 'light' | 'first'; /** `scans`: the owner's own long strokes along the arms, as the first engine laid them. */ lines?: 'grown' | 'scans'; /** The picture as key.wgsl leaves it; `shown` is then its light. Without it `shown` is the plain picture's. */ keyed?: Picture }
/** Where a point is on the page, and how far off. What else a projection gives is not read. */
export type See = (x: number, y: number, z: number) => [x: number, y: number, depth: number, ...rest: number[]] | null;
export interface Placed { index: number; x: number; y: number; size: number; form: 'dot' | 'knot' | 'star'; made: boolean }

/** The owner's dots are longer than round: at the same length they hold 0.72 of a disc's ink. Grown ones are drawn as much smaller, so nobody finds them by weight. */
export const SLIM = .85;
/** Pixels across for a mark, from its own number: the same at every distance but for a small share of nearness. */
export function markOf(id: number, big: number, near: number, pen: number, out = 0): { form: 0 | 1 | 2; size: number; ink: number } {
  const v = unit(id, 30), u = unit(id, 20), form = big && v < .035 || v > .988 ? 2 : big && v < .12 ? 1 : 0;
  const size = Math.max(1.6, pen * near * (form === 2 ? 11 + 9 * u * u : form === 1 ? 7 + 6 * u : (2.2 + 4.2 * u ** 2.2) * (1 + .55 * out))); return { form, size, ink: size * size * (form === 2 ? .16 : form === 1 ? .32 : .62) };
}
/** The first engine's dot, laid out on a page of 800. */
const markFirst = (width: number, what: number, near: number, k: number): ReturnType<typeof markOf> => { const form = Math.floor(what) as 0 | 1 | 2, size = Math.max(1.6, width * k * near); return { form, size, ink: size * size * (form === 2 ? .16 : form === 1 ? .32 : .62) }; };
/** Far from the middle the owner's dots grow and stand apart: 0 inside, 1 outside. Radius in the galaxy's own scale lengths. */
export const outer = (r: number) => { const t = Math.min(1, Math.max(0, (r - 1) / 2.4)); return t * t * (3 - 2 * t); };
/** Light on paper: faint light still gets its dots, as in the owner's outskirts. */
export const faint = (v: number) => v ** .8;
/** Pen for a page this high: one pixel at 1000 lines, not below 0.4; and the side of a cell. */
export const penOf = (h: number) => Math.max(.4, h / 1000), cellOf = (pen: number) => Math.max(8, 12 * pen);
/** A dot of the star field (anchors.ts): its place among its like, and its mark, fine as old stars are. */
export const standAt = (id: number) => unit(id, 91);
const standMark = (id: number, near: number, pen: number): ReturnType<typeof markOf> => { const size = Math.max(1.2, (1.7 + 1.7 * unit(id, 20) ** 2.2) * pen * near); return { form: 0, size, ink: .62 * size * size }; };
/** Light of the keyed picture, its night taken off. */
export const keyedLight = (p: Picture): Float32Array => Float32Array.from({ length: p.w * p.h }, (_, i) => Math.min(1, Math.max(0, (.2126 * p.rgb[3 * i]! + .7152 * p.rgb[3 * i + 1]! + .0722 * p.rgb[3 * i + 2]! - .036) / .964)));
export const nearness = (home: number, depth: number) => Math.min(1.35, Math.max(.75, home / depth));

/** How far the disc is tipped from face on, 0 to 90 degrees, and what a unit is on the page. */
const flatOf = (see: See) => {
  const o = see(0, 0, 0), e = 1e-3, step = [see(e, 0, 0), see(0, e, 0), see(0, 0, e)]; if (!o || step.some(p => !p)) return null; const [x, y, z] = step.map(p => [(p![0] - o[0]) / e, (p![1] - o[1]) / e]) as [number[], number[], number[]];
  // Pixels a unit: the page's two directions are at right angles, so the three steps hold it twice.
  const scale = Math.sqrt([...x, ...y, ...z].reduce((s, v) => s + v * v, 0) / 2), l = Math.hypot(z[0]!, z[1]!); return { o, scale, sin: Math.min(1, l / scale) };
};
/** Towards the eye, for one far off. */
const toEye = (see: See) => { const o = see(0, 0, 0)!, e = 1e-3, [a, b] = [0, 1].map(c => [see(e, 0, 0)!, see(0, e, 0)!, see(0, 0, e)!].map(p => p[c]! - o[c]!)) as [number[], number[]], n = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], l = Math.hypot(...n) || 1; return n.map(v => v / l); };
/** The first engine's lines on this page, in pixels: strokes to lay as ribbons, beads as stamps, pen lines. Twin of vs_ribbon, vs_bead and vs_hatch in marks.wgsl. */
interface FirstMarks { ribbons: { k: number; x: Float32Array; y: Float32Array; w: Float32Array; times: number; a: number }[]; beads: { tile: number; x: number; y: number; cos: number; sin: number; size: number; a: number }[]; pens: { ax: number; ay: number; bx: number; by: number; wide: number }[] }
function firstMarks(w: number, h: number, see: See, home: number, first: FirstScene, meta: StrokesMeta, penlines: VectorSheet, pen: number, arms = true): FirstMarks {
  const out: FirstMarks = { ribbons: [], beads: [], pens: [] }, k = Math.min(w, h) / PAGE * pen / penOf(h), flat = flatOf(see); if (!flat) return out; const tip = Math.asin(flat.sin) * 180 / Math.PI, unit_ = flat.o[2] * flat.scale / home, near = (depth: number) => Math.min(1.3, nearness(home, depth)), side = PAGE * k;
  const at = (p: ArrayLike<number>) => see(p[0]!, p[1]!, p[2]!);
  const eye = toEye(see), keep = (yes: boolean) => yes ? inclKeep(Math.cos(tip * Math.PI / 180)) : 1;
  for (const s of allRibbons(first, arms)) { if (beaded(s, meta)) continue; const n = s.at.length / 3, x = new Float32Array(n), y = new Float32Array(n), wide = new Float32Array(n), run = lengths(s.at), long = run[n - 1]! || 1, cell = cellHeight(s.w, meta.thick[s.k] ?? 10, meta.h) * k; let ok = true;
    for (let i = 0; i < n; i++) { const p = at(s.at.subarray(3 * i, 3 * i + 3)); if (!p) { ok = false; break; } x[i] = p[0]; y[i] = p[1]; wide[i] = cell * taper(s, run[i]! / long) * (s.thin?.[i] ?? 1) * near(p[2]); }
    if (ok) out.ribbons.push({ k: s.k, x, y, w: wide, times: s.stretch ? 1 : repeats(long * unit_, cell, meta), a: strength(s, eye) * keep(fades(s)) }); }
  for (const b of beads(allRibbons(first, arms), meta, unit_ / k)) { const p = see(b.at[0]!, b.at[1]!, b.at[2]!), q = see(b.to[0]!, b.to[1]!, b.to[2]!); if (!p || !q) continue; const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), cos = l ? dx / l : 1, sin = l ? dy / l : 0, g = side * near(p[2]); out.beads.push({ tile: b.tile, x: p[0] - sin * b.off * g, y: p[1] + cos * b.off * g, cos, sin, size: b.size * g, a: b.a * keep(b.fades) }); }
  const zoom = unit_ / UNIT;
  for (const t of first.hatches) { const p = at(t.a), q = at(t.b); if (!p || !q) continue; const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), ex = l ? dx / l : 1, ey = l ? dy / l : 0, c = Math.cos(t.dAng), s = Math.sin(t.dAng), ux = ex * c - ey * s, uy = ex * s + ey * c, long = t.len * zoom, cx = p[0] - ey * t.offN * zoom + ux * t.offF * zoom, cy = p[1] + ex * t.offN * zoom + t.offY * zoom + uy * t.offF * zoom;
    for (const [x0, y0, x1, y1, r] of penLines(penlines, t.tile)) { const X = (a: number, b: number) => cx + long * (ux * a - uy * HATCH.flat * b), Y = (a: number, b: number) => cy + long * (uy * a + ux * HATCH.flat * b); out.pens.push({ ax: X(x0!, y0!), ay: Y(x0!, y0!), bx: X(x1!, y1!), by: Y(x1!, y1!), wide: 2 * Math.max(PEN / 2 * HATCH.pen * k, r! * long * Math.sqrt(HATCH.flat)) }); } }
  return out;
}
/** Starlight a tipped disc keeps from its own dust, against face on (kernels/project.ts). */
export const inclKeep = (cos: number) => { const x = .38 / Math.max(Math.abs(cos), .14); return (1 - Math.exp(-x)) / x / .83195; };
/** The owner's drawings: twin of vs_pen and vs_stamp. */
function layPlaced(page: InkPage, w: number, h: number, see: See, home: number, p: Sketched, S: NonNullable<Drawings['first']>, ask: Ask, D: Drawings) {
  const k = Math.min(w, h) / PAGE * ask.pen / penOf(h), ink = ask.mode.ink, frames = new Map<string, ReturnType<typeof look>>();
  const look = (c: Vec3, n: Vec3) => { const o = see(...c), e = 1e-3, q = [see(c[0] + e, c[1], c[2]), see(c[0], c[1] + e, c[2]), see(c[0], c[1], c[2] + e)]; if (!o || q.some(v => !v)) return null; const g = q.map(v => [(v![0] - o[0]) / e, (v![1] - o[1]) / e]) as [number, number][], scale = Math.sqrt(g.reduce((s, v) => s + v[0] ** 2 + v[1] ** 2, 0) / 2), m = [0, 1].map(i => (g[0]![i]! * n[0] + g[1]![i]! * n[1] + g[2]![i]! * n[2]) / scale), l = Math.hypot(m[0]!, m[1]!), down = l > 1e-3 ? [-m[0]! / l, -m[1]! / l] : [0, 1]; return { o, scale, down, along: [down[1]!, -down[0]!], cos: Math.sqrt(Math.max(0, 1 - l * l)), behind: (q[0]![2] - o[2]) * n[0] + (q[1]![2] - o[2]) * n[1] + (q[2]![2] - o[2]) * n[2] > 0 }; };
  const frame = (q: Pen | Stamp) => { const id = q.centre.join() + q.normal.join(); if (!frames.has(id)) frames.set(id, look(q.centre, q.normal)); return frames.get(id)!; }, wanted = (q: Pen | Stamp) => q.group === 'base' || q.group === ask.sketch || q.group === ask.crossing, unit_ = (see(0, 0, 0)?.[2] ?? home) / home * (look([0, 0, 0], [0, 0, 1])?.scale ?? 0);
  const at = (q: Pen | Stamp, v: Vec3) => { if (q.board === 'page') return [w * q.centre[0] + v[0] * k, h * q.centre[1] + v[1] * k, 1] as [number, number, number]; if (!q.board) return see(...v); if (q.board === 'ghost') { const f = frame(q); return f && [w / 2 - .32 * (f.o[0] - w / 2) + v[0] * f.scale, h / 2 - .32 * (f.o[1] - h / 2) + v[1] * f.scale, 1] as [number, number, number]; } const f = frame(q), y = v[1] * Math.max(Math.abs(q.least), f?.cos ?? 0), x = q.least < 0 && f?.behind ? -v[0] : v[0]; return f && [f.o[0] + (f.along[0]! * x + f.down[0]! * y) * f.scale, f.o[1] + (f.along[1]! * x + f.down[1]! * y) * f.scale, f.o[2]] as [number, number, number]; };
  const strength = (q: Pen | Stamp) => { if (q.board === 'page') return q.alpha; const f = frame(q); return !f ? 0 : q.alpha * (q.fades ? inclKeep(f.cos) : 1); };
  const stamp = (q: Stamp) => { const a = wanted(q) ? strength(q) : 0, m = a && at(q, q.at); if (!m) return; const own = q.own ? rgbOf(q.own) : ink, sheet = q.sheet === 'dots' ? D.dots : S[q.sheet]; if (q.wide) { const s = q.wide * k * (q.grow ? Math.min(1.6, Math.max(.8, q.grow * unit_ / UNIT / k)) : 1) / (q.sheet === 'dots' ? D.dots.fill[q.tile] ?? 1 : 1); page.stamp(sheet, q.tile, m[0], m[1], s * q.u[0], s * q.u[1], s * q.v[0], s * q.v[1], own, a); return; } const [u, v] = [q.u, q.v].map(e => { const t = at(q, [q.at[0] + e[0], q.at[1] + e[1], q.at[2] + e[2]]) ?? m, x = t[0] - m[0], y = t[1] - m[1], g = q.grow < 0 ? 1 : Math.max(1, 3 * k / Math.max(Math.hypot(x, y), 1e-3)); return [x * g, y * g]; }); page.stamp(sheet, q.tile, m[0], m[1], u![0]!, u![1]!, v![0]!, v![1]!, own, a); };
  page.what = 'drawings'; for (const q of p.stamps) if (q.sheet === 'cores') stamp(q);
  // Joined lines are laid as one, so that they do not darken where they meet.
  let run: { x: number[]; y: number[]; w: number; a: number } | undefined; const end = () => { if (run) page.stroke({ x: Float32Array.from(run.x), y: Float32Array.from(run.y), w: new Float32Array(run.x.length).fill(run.w), n: run.x.length }, ink, run.a); run = undefined; };
  for (const q of p.pens) { const a = wanted(q) ? strength(q) : 0, s = a && at(q, q.a), t = a && at(q, q.b); if (!s || !t) { end(); continue; } const wide = PEN * q.ps * k; if (!run || Math.hypot(run.x.at(-1)! - s[0], run.y.at(-1)! - s[1]) > .01 || run.a !== a) { end(); run = { x: [s[0]], y: [s[1]], w: wide, a }; } run.x.push(t[0]); run.y.push(t[1]); } end();
  page.what = 'arms'; if (p.quads?.length) { const f = look([0, 0, 0], [0, 0, 0]); for (const q of p.quads) { const c = q.p.map(v => { if (!q.board) return see(...v); return f && [f.o[0] + v[0] * f.scale, f.o[1] + v[1] * f.scale] as const; }); if (c.every(Boolean)) page.quad(S.strokes, q.row, c as unknown as [number, number][], q.from, q.to, ink, q.alpha); } } page.what = 'drawings';
  for (const sheet of ['pieces', 'dots', 'knots', 'sparks'] as const) for (const q of p.stamps) if (q.sheet === sheet) stamp(q); page.what = 'arms';
}
function layFirst(page: InkPage, w: number, h: number, see: See, home: number, first: FirstScene, S: NonNullable<Drawings['first']>, ask: Ask, D: Drawings) {
  const m = firstMarks(w, h, see, home, first, S.strokes.meta, S.penlines, ask.pen, ask.sketch !== 'arms'), ink = ask.mode.ink; if (ask.sky) layPlaced(page, w, h, see, home, ask.sky, S, ask, D); layPlaced(page, w, h, see, home, first.placed, S, ask, D);
  for (const r of m.ribbons) page.ribbon(S.strokes, r.k, { x: r.x, y: r.y, w: r.w, n: r.x.length }, 0, r.times, ink, r.a);
  for (const b of m.beads) page.stamp(S.pieces, b.tile, b.x, b.y, b.size * b.cos, b.size * b.sin, -b.size * b.sin, b.size * b.cos, ink, b.a);
  page.what = 'dust'; for (const p of m.pens) page.stroke({ x: Float32Array.of(p.ax, p.bx), y: Float32Array.of(p.ay, p.by), w: Float32Array.of(p.wide, p.wide), n: 2 }, ink, 1); page.what = 'arms';
}

/** `shown`: the engine's picture, light 0 to 1 as encoded for the screen. `home`: distance at which marks have their plain size. */
export function drawPoints(page: InkPage, see: See, home: number, scene: DrawnScene, shown: Float32Array, D: Drawings, ask: Ask, tooth?: Float32Array): { placed: Placed[]; cover: Float32Array } {
  const { w, h } = page.size, A = scene.anchors, cells = new Cells(w, h, cellOf(ask.pen)), lift = ask.keyed ? (v: number) => v : faint, most = ask.keyed && dryFor(ask.mode.id) ? .66 / .92 : 1, knee = DOTS[dryFor(ask.mode.id) ? 'dry' : 'ink'], cover = shown.map(v => dotted(most * coverOf(lift(v), true), knee)), placed: Placed[] = [], at: ([number, number, ReturnType<typeof markOf>] | null)[] = [];
  page.press = dryFor(ask.mode.id)?.press ?? 1; cells.wantFrom(cover); const laid = linesOf(ask.mode.id, ask.lines) === 'scans' && !!D.first && !!scene.first, dealt = ask.dots === 'first' ? scene.laid : undefined, free = (i: number) => laid && !!scene.back?.[i];
  const o = see(0, 0, 0), room = o ? (o[3]! / (105 * ask.pen)) ** 2 : 1;
  for (let i = 0; i < A.n; i++) { const p = see(A.x[i]!, A.y[i]!, A.z[i]!); if (!p || free(i) || p[0] < -20 || p[1] < -20 || p[0] > w + 20 || p[1] > h + 20) { at.push(null); continue; } const m = dealt ? markFirst(dealt[2 * i]!, dealt[2 * i + 1]!, nearness(home, p[2]), Math.min(w, h) / PAGE * ask.pen / penOf(h)) : A.stands?.[i] ? standMark(A.id[i]!, nearness(home, p[2]), ask.pen) : markOf(A.id[i]!, A.big[i]!, nearness(home, p[2]), ask.pen, outer(Math.hypot(A.x[i]!, A.y[i]!))); at.push([p[0], p[1], m]); if (dealt || !A.stands?.[i]) cells.offer(p[0], p[1], m.ink); }
  cells.finish(); const ink = (heat: number): Rgb => ask.colour ? ask.mode.inks[heat]! : ask.mode.ink;
  const three = !!ask.keyed && ask.mode.id === 'pencil', tint = (i: number, x: number, y: number): Rgb => { if (!three || !ask.colour) return ink(A.heat[i]!); if (A.heat[i]! >= 11 && unit(A.id[i]!, 46) < .3) return ask.mode.inks[11]!; const c = [0, 0, 0], q = ask.keyed!; for (let k = 0; k < 9; k++) { const o = 3 * (Math.min(h - 1, Math.max(0, Math.trunc(y + (Math.floor(k / 3) - 1) * 4 * ask.pen))) * w + Math.min(w - 1, Math.max(0, Math.trunc(x + (k % 3 - 1) * 4 * ask.pen)))); for (let j = 0; j < 3; j++) c[j]! += q.rgb[o + j]! / 9; } const warm = Math.min(1, Math.max(0, (.2126 * c[0]! + .7152 * c[1]! + .0722 * c[2]! - .036) / .964)) + .8 * (c[0]! - c[2]!) + .1 * (unit(A.id[i]!, 45) - .5), u = Math.min(1, Math.max(0, (warm - .42) / .14)), t = u * u * (3 - 2 * u); return ask.mode.inks[7]!.map((v, j) => v + (ask.mode.inks[0]![j]! - v) * t) as unknown as Rgb; };
  if (ask.alone && ask.sky && D.first) { layPlaced(page, w, h, see, home, ask.sky, D.first, ask, D); const dry = dryFor(ask.mode.id); if (dry && tooth) settle(page, tooth, Math.sqrt(tooth.length), dry); return { placed, cover }; }
  if (dryFor(ask.mode.id)) for (const s of scene.sides) { const q: number[] = [], m = s.at.length / 3, mid = see(s.at[3 * (m >> 1)]!, s.at[3 * (m >> 1) + 1]!, s.at[3 * (m >> 1) + 2]!); if (!mid) continue; let light = 0; for (let k = 0; k < 9; k++) { const x = Math.floor(mid[0] + (k % 3 - 1) * 5 * ask.pen), y = Math.floor(mid[1] + (Math.floor(k / 3) - 1) * 5 * ask.pen); light += shown[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]! / 9; } const amp = Math.min(1, Math.max(0, (lift(light) * 1.15 - .12 - .75 * s.order) / .25)); if (!amp) continue;
    for (let i = 0; i < m; i++) { const p = see(s.at[3 * i]!, s.at[3 * i + 1]!, s.at[3 * i + 2]!); if (!p) { q.length = 0; break; } q.push(p[0], p[1]); } if (q.length > 5) stick(page, broad(null, q, ask.pen * Math.min(1.3, home / mid[2]) * s.weight, s.id), (s.lane ? .34 : .42) * Math.sqrt(amp), ask.colour && (s.lane || three) ? ask.mode.inks[three ? 7 : 3]! : ask.mode.ink, s.id); }
  if (laid) layFirst(page, w, h, see, home, scene.first!, D.first!, ask, D);
  for (const s of scene.strands) { if (laid && (!s.mass || s.heart && scene.first!.placed.stamps.some(q => q.sheet === 'cores'))) continue; page.what = s.mass ? 'cores' : s.lane ? 'dust' : 'arms'; const q: number[] = []; let light = 0, n = 0, depth = 0; const go = () => { if (n > 3) { const amp = grown(s.order, light / n, .5); if (amp) page.stroke(byHand(q, ask.pen * Math.min(1.3, nearness(home, depth / n)) * s.weight * Math.sqrt(amp), s.id, 1.3 * ask.wobble), ask.mode.ink); } q.length = 0; light = n = depth = 0; };
    for (let i = 0; i < s.at.length; i += 3) { const p = see(s.at[i]!, s.at[i + 1]!, s.at[i + 2]!); if (!p) { go(); continue; } q.push(p[0], p[1]); depth += p[2]; n++; if (p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h) light += shown[Math.floor(p[1]) * w + Math.floor(p[0])]!; } go(); }
  for (let i = 0; i < A.n; i++) { const p = at[i]; if (!p) continue; const [x, y, m] = p, g = dealt ? Number(dealt[2 * i + 1]! % 1 * A.n < FIRST.marks) : A.stands?.[i] ? Number(standAt(A.id[i]!) < room) : grown(A.rank[i]!, cells.at(x, y)); if (!g) continue; const id = A.id[i]!, side = m.size * Math.sqrt(g), c = tint(i, x, y), made = m.form !== 2 && !!D.hand && unit(id, 40) > ask.own; placed.push({ index: i, x, y, size: side, form: (['dot', 'knot', 'star'] as const)[m.form], made });
    if (m.form === 2) { const a = (unit(id, 22) - .5) * .7, k = side * 1.15; page.stamp(D.stars, scene.star[i]!, x, y, k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), c, 1); }
    else if (made) { const pt = m.form ? 8 : 3.2 + 2 * unit(id, 41), b = D.hand!.dot(pt, id); page.blot(b, x, y, side * .5 * SLIM * (b.size / pt), unit(id, 22) * 6.283185, c, 1); }
    else { const f = scene.face[i]!, a = unit(id, 22) * 6.283185, k = side / D.dots.fill[f]!; page.stamp(D.dots, f, x, y, k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), c, 1); } }
  const dry = dryFor(ask.mode.id); if (dry && tooth) settle(page, tooth, Math.sqrt(tooth.length), dry);
  return { placed, cover };
}
/** Drawn cover against wanted, RMS over squares of the page. */
export function toneError(page: InkPage, cover: Float32Array, box = 24): number { let se = 0, n = 0; for (let y = 0; y + box <= page.h; y += box) for (let x = 0; x + box <= page.w; x += box) { let d = 0; for (let v = 0; v < box; v++) for (let u = 0; u < box; u++) { const o = (y + v) * page.w + x + u; d += page.ink[4 * o + 3]! - cover[o]!; } se += (d / box ** 2) ** 2; n++; } return Math.sqrt(se / n); }
