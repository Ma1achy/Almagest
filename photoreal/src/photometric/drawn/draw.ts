/** The drawn stage on the processor: the twin of stage.ts and its shaders, step for step. Tests and offline pictures use it. */
import type { DrawnScene } from './anchors';
import { unit } from './chance';
import { broad, dryFor, settle, side as stick } from './dry';
import type { Hand } from './grow';
import { byHand } from './hand';
import { InkPage, type Rgb, type Sheet } from './page';
import type { Mode } from './paper';
import { Cells, coverOf, grown } from './tone';

export interface Drawings { dots: Sheet & { /** Longest side of each dot over its cell. */ fill: number[] }; stars: Sheet; hand?: Hand }
export interface Ask { mode: Mode; pen: number; colour: boolean; /** Share of the owner's own drawings among the dots; the rest are grown. */ own: number; wobble: number }
export type See = (x: number, y: number, z: number) => [x: number, y: number, depth: number, scale: number] | null;
export interface Placed { index: number; x: number; y: number; size: number; form: 'dot' | 'knot' | 'star'; made: boolean }

/** The owner's dots are longer than round: at the same length they hold 0.72 of a disc's ink. Grown ones are drawn as much smaller, so nobody finds them by weight. */
export const SLIM = .85;
/** Pixels across for a mark, from its own number: the same at every distance but for a small share of nearness. */
export function markOf(id: number, big: number, near: number, pen: number, out = 0): { form: 0 | 1 | 2; size: number; ink: number } {
  const v = unit(id, 30), u = unit(id, 20), form = big && v < .035 || v > .988 ? 2 : big && v < .12 ? 1 : 0;
  const size = pen * near * (form === 2 ? 11 + 9 * u * u : form === 1 ? 7 + 6 * u : (2.2 + 4.2 * u ** 2.2) * (1 + .55 * out)); return { form, size, ink: size * size * (form === 2 ? .16 : form === 1 ? .32 : .62) };
}
/** Far from the middle the owner's dots grow and stand apart: 0 inside, 1 outside. Radius in the galaxy's own scale lengths. */
export const outer = (r: number) => { const t = Math.min(1, Math.max(0, (r - 1) / 2.4)); return t * t * (3 - 2 * t); };
/** Light on paper: faint light still gets its dots, as in the owner's outskirts. */
export const faint = (v: number) => v ** .8;
export const nearness = (home: number, depth: number) => Math.min(1.35, Math.max(.75, home / depth));

/** `shown`: the engine's picture, light 0 to 1 as encoded for the screen. `home`: distance at which marks have their plain size. */
export function drawPoints(page: InkPage, see: See, home: number, scene: DrawnScene, shown: Float32Array, D: Drawings, ask: Ask, tooth?: Float32Array): { placed: Placed[]; cover: Float32Array } {
  const { w, h } = page, A = scene.anchors, cells = new Cells(w, h, 12), cover = shown.map(v => coverOf(faint(v), true)), placed: Placed[] = [], at: ([number, number, ReturnType<typeof markOf>] | null)[] = [];
  page.press = dryFor(ask.mode.id)?.press ?? 1; cells.wantFrom(cover);
  for (let i = 0; i < A.n; i++) { const p = see(A.x[i]!, A.y[i]!, A.z[i]!); if (!p || p[0] < -20 || p[1] < -20 || p[0] > w + 20 || p[1] > h + 20) { at.push(null); continue; } const m = markOf(A.id[i]!, A.big[i]!, nearness(home, p[2]), ask.pen, outer(Math.hypot(A.x[i]!, A.y[i]!))); at.push([p[0], p[1], m]); cells.offer(p[0], p[1], m.ink); }
  cells.finish(); const ink = (heat: number): Rgb => ask.colour ? ask.mode.inks[heat]! : ask.mode.ink;
  if (dryFor(ask.mode.id)) for (const s of scene.sides) { const q: number[] = [], m = s.at.length / 3, mid = see(s.at[3 * (m >> 1)]!, s.at[3 * (m >> 1) + 1]!, s.at[3 * (m >> 1) + 2]!); if (!mid) continue; let light = 0; for (let k = 0; k < 9; k++) { const x = Math.floor(mid[0] + (k % 3 - 1) * 5 * ask.pen), y = Math.floor(mid[1] + (Math.floor(k / 3) - 1) * 5 * ask.pen); light += shown[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]! / 9; } const amp = Math.min(1, Math.max(0, (faint(light) * 1.15 - .12 - .75 * s.order) / .25)); if (!amp) continue;
    for (let i = 0; i < m; i++) { const p = see(s.at[3 * i]!, s.at[3 * i + 1]!, s.at[3 * i + 2]!); if (!p) { q.length = 0; break; } q.push(p[0], p[1]); } if (q.length > 5) stick(page, broad(null, q, ask.pen * Math.min(1.3, home / mid[2]) * s.weight, s.id), (s.lane ? .34 : .42) * Math.sqrt(amp), ask.colour && s.lane ? ask.mode.inks[3]! : ask.mode.ink, s.id); }
  for (const s of scene.strands) { const q: number[] = []; let light = 0, n = 0, depth = 0; const go = () => { if (n > 3) { const amp = grown(s.order, light / n, .5); if (amp) page.stroke(byHand(q, ask.pen * Math.min(1.3, nearness(home, depth / n)) * s.weight * Math.sqrt(amp), s.id, 1.3 * ask.wobble), ask.mode.ink); } q.length = 0; light = n = depth = 0; };
    for (let i = 0; i < s.at.length; i += 3) { const p = see(s.at[i]!, s.at[i + 1]!, s.at[i + 2]!); if (!p) { go(); continue; } q.push(p[0], p[1]); depth += p[2]; n++; if (p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h) light += shown[Math.floor(p[1]) * w + Math.floor(p[0])]!; } go(); }
  for (let i = 0; i < A.n; i++) { const p = at[i]; if (!p) continue; const [x, y, m] = p, g = grown(A.rank[i]!, cells.at(x, y)); if (!g) continue; const id = A.id[i]!, side = m.size * Math.sqrt(g), c = ink(A.heat[i]!), made = m.form !== 2 && !!D.hand && unit(id, 40) > ask.own; placed.push({ index: i, x, y, size: side, form: (['dot', 'knot', 'star'] as const)[m.form], made });
    if (m.form === 2) { const a = (unit(id, 22) - .5) * .7, k = side * 1.15; page.stamp(D.stars, scene.star[i]!, x, y, k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), c, 1); }
    else if (made) { const pt = m.form ? 8 : 3.2 + 2 * unit(id, 41), b = D.hand!.dot(pt, id); page.blot(b, x, y, side * .5 * SLIM * (b.size / pt), unit(id, 22) * 6.283185, c, 1); }
    else { const f = scene.face[i]!, a = unit(id, 22) * 6.283185, k = side / D.dots.fill[f]!; page.stamp(D.dots, f, x, y, k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), c, 1); } }
  const dry = dryFor(ask.mode.id); if (dry && tooth) settle(page, tooth, Math.sqrt(tooth.length), dry);
  return { placed, cover };
}
/** Drawn cover against wanted, RMS over squares of the page. */
export function toneError(page: InkPage, cover: Float32Array, box = 24): number { let se = 0, n = 0; for (let y = 0; y + box <= page.h; y += box) for (let x = 0; x + box <= page.w; x += box) { let d = 0; for (let v = 0; v < box; v++) for (let u = 0; u < box; u++) { const o = (y + v) * page.w + x + u; d += page.ink[4 * o + 3]! - cover[o]!; } se += (d / box ** 2) ** 2; n++; } return Math.sqrt(se / n); }
