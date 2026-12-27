/** Draws scene G in any mode: dots by record, knots and drawn stars for the bright, the owner's long strokes on arms and lanes. */
import { Cells, coverOf, grown } from '../../src/engine/drawn/marks/tone';
import { InkPage, type Sheet, type Rgb } from '../../src/engine/drawn/page';
import { MODES, biteOf, compose, toothOf, type Mode, type Texture } from '../../src/engine/drawn/marks/paper';
import { name, noise1, unit } from '../../src/engine/drawn/placement/chance';
import { byHand, setHand } from '../../src/engine/drawn/hand';
import { Hand } from '../../src/engine/drawn/placement/grow';
import { broad, dryFor, settle, side as sideStroke } from '../../src/engine/drawn/marks/dry';
import { faint, outer } from '../../src/engine/drawn/draw';
import { faces } from '../../src/engine/drawn/placement/order';
import { existsSync, readFileSync } from 'node:fs';
import { dustPlane, project, shown, type Eye, type Galaxy } from './galaxy';
import { paper, sheet } from './files';

export interface Kit { whole?: ReturnType<typeof sheet>; dots: ReturnType<typeof sheet>; knots: Sheet; stars: ReturnType<typeof sheet>; cores: ReturnType<typeof sheet>; strokes: ReturnType<typeof sheet>; tooth: Float32Array; tex: Texture; small: number[]; large: number[]; hand?: Hand; /** Share of marks that are the owner's own drawings; the rest are grown. */ own: number }
/** With SHEETS and HAND set: the marks of the second reading of the scans, and the hand learned from them. */
export function kit(): Kit { const N = process.env.SHEETS, own = +(process.env.OWN ?? .35), T = { tooth: toothOf(512, 3), tex: paper() };
  if (N && existsSync(N + '/dots.json')) { const dots = sheet('dots', N), size = dots.meta.extent as number[], all = size.map((s, i) => ({ s, i })), hand = process.env.HAND ? new Hand(JSON.parse(readFileSync(process.env.HAND, 'utf8'))) : undefined; setHand(hand ?? null); dots.meta.size = size.map(s => s * 32 * 4 / 64); return { ...T, dots, knots: sheet('knots', N), whole: sheet('whole', N), stars: existsSync(N + '/stars.json') ? sheet('stars', N) : sheet('stars'), cores: sheet('cores', N), strokes: sheet('strokes', N), small: all.filter(a => a.s < 6.5).map(a => a.i), large: all.filter(a => a.s >= 6.5).map(a => a.i), hand, own }; }
  const dots = sheet('dots'), size = dots.meta.size as number[], all = size.map((s, i) => ({ s, i }));
  return { dots, knots: sheet('knots'), stars: sheet('stars'), cores: sheet('cores'), strokes: sheet('strokes'), ...T, own: 1, small: all.filter(a => a.s < 15).map(a => a.i), large: all.filter(a => a.s >= 13).map(a => a.i) }; }

export interface Ask { lines?: boolean; pen?: number; gain?: number; colour?: boolean; dotsOnly?: boolean; linesOnly?: boolean }
export function drawGalaxy(g: Galaxy, e: Eye, mode: Mode, K: Kit, ask: Ask = {}) {
  const dry = ask.dotsOnly ? undefined : dryFor(mode.id), pen = (ask.pen ?? 1) * (mode.id === 'chalk' ? 1.35 : 1), dust = dustPlane(g, e), L = shown(g, e, dust, ask.gain ?? 2.4), page = new InkPage(e.w, e.h), cells = new Cells(e.w, e.h, 12), A = g.anchors, cover = L.map(v => coverOf(faint(v), true));
  const bite = mode.tooth && !dry ? biteOf(K.tooth, 512, mode.tooth) : undefined, col = (h: number): Rgb => mode.colour || ask.colour ? mode.inks[h]! : mode.ink;
  if (dry) page.press = dry.press; cells.wantFrom(cover);
  const X = new Float32Array(A.n), Y = new Float32Array(A.n), T = new Float32Array(A.n), S = new Float32Array(A.n), F = new Uint8Array(A.n);
  for (let i = 0; i < A.n; i++) { const [x, y, d] = project(e, A.x[i]!, A.y[i]!, A.z[i]!); X[i] = x; Y[i] = y; if (d < 0 || x < -20 || y < -20 || x > e.w + 20 || y > e.h + 20) continue;
    const t = T[i] = dust.at(x, y, d), id = A.id[i]!, u = unit(id, 20), v = unit(id, 30), near = Math.min(1.35, Math.max(.75, e.dist / d));
    // What a mark is: mostly dots; bright young things now and then a knot or a drawn star.
    F[i] = A.big[i] && v < .035 ? 2 : v > .988 ? 2 : A.big[i] && v < .12 ? 1 : 0;
    S[i] = pen * near * (F[i] === 2 ? 11 + 9 * u * u : F[i] === 1 ? 7 + 6 * u : (2.2 + 4.2 * u ** 2.2) * (1 + .55 * outer(Math.hypot(A.x[i]!, A.y[i]!))));
    cells.offer(x, y, t * S[i]! ** 2 * (F[i] === 2 ? .16 : F[i] === 1 ? .32 : .62)); }
  cells.finish();
  const face = faces(A.x, A.y, A.rank, .32, K.small.length, 9), star = faces(A.x, A.y, A.rank, .9, K.stars.count, 10);
  const sizes: [number, number][] = [], fresh = new Set<number>();
  let kept = 0; const set = K.dots.meta.size as number[];
  const line = (at: (s: number) => [number, number, number] | null, n: number, draw: (q: number[], cut: number, d: number) => void) => { let q: number[] = [], c = 0, d = 0, m = 0; const go = () => { if (q.length > 7) draw(q, c / m, d / m); q = []; c = d = m = 0; };
    for (let i = 0; i <= n; i++) { const p = at(i / n); if (!p) { go(); continue; } const [x, y, z] = project(e, p[0], p[1], p[2]); if (z < 0 || x > 0 && y > 0 && x < e.w && y < e.h && L[Math.floor(y) * e.w + Math.floor(x)]! < .1) { go(); continue; } q.push(x, y); c += x > 0 && y > 0 && x < e.w && y < e.h ? L[Math.floor(y) * e.w + Math.floor(x)]! * dust.at(x, y, z) ** .5 : 0; d += z; m++; } go(); };
  if (ask.lines !== false && !ask.dotsOnly) {
    const kinds = K.strokes.meta.kind as string[], pool = (k: string[]) => kinds.map((q, i) => ({ q, i })).filter(a => k.includes(a.q)).map(a => a.i), long = pool(['plain', 'spurred', 'broken', 'WP', 'WS', 'WK', 'WB']), faint = pool(['faint', 'broken', 'WF', 'WD', 'WK']);
    for (let k = 0; k < g.arms; k++) { const r0 = g.rTip, r1 = Math.min(g.rEnd[k % g.rEnd.length]!, 2.7), W = .035 + .05 * .5;
      // Strands of an arm, in order of weight: the first ones are always there, later ones only where the arm is bright.
      for (let f = 0; f < (ask.linesOnly ? 34 : 11); f++) { const id = name(900 + k, f, 3), side = (unit(id, 1) + unit(id, 2) - 1) * 2.4, a = f < 1 ? 0 : unit(id, 3) * .62, b = Math.min(1, a + (f < 1 ? 1 : .22 + .38 * unit(id, 4)));
        const at = (s: number): [number, number, number] => { if (!f && g.bar && s < .1) { const h = s / .1, q = h * h, e0 = at(.1), flip = Math.cos(Math.atan2(e0[1], e0[0]) - g.barTurn) < 0 ? -1 : 1, u = flip * g.bar * (.72 + .3 * h); return [u * Math.cos(g.barTurn) * (1 - q) + e0[0] * q, u * Math.sin(g.barTurn) * (1 - q) + e0[1] * q, 0]; } const q = a + (b - a) * (!f && g.bar ? (s - .1) / .9 : s), r = r0 * (r1 / r0) ** q, th = g.arm(k, r) + (side * W * (1 + .6 * q) + .02 * noise1(id, 5 * q)) / Math.max(r, .2) ; return [r * Math.cos(th), r * Math.sin(th), g.dustZ(r * Math.cos(th), r * Math.sin(th))]; };
        line(at, 90, (q, c, d) => { const amp = grown(f / (ask.linesOnly ? 34 : 11) * .6, c, .5); if (!amp) return; kept++; const near = Math.min(1.3, e.dist / d);
          if (ask.linesOnly) { page.stroke(byHand(q, pen * near * (f ? .8 + .7 * unit(id, 7) : 1.5) * Math.sqrt(amp), id, 1.3), mode.ink, 1); return; } if (dry && f && !ask.linesOnly) { sideStroke(page, broad(K.hand ?? null, q, pen * near * (13 + 12 * unit(id, 5)), id), .42 * Math.sqrt(amp), col(8), id); return; }
          if (f % 2 === 1) { const h = pen * near * (26 + 16 * unit(id, 5)), n = q.length / 2, w = new Float32Array(n).fill(h), x = new Float32Array(n), y = new Float32Array(n); for (let i = 0; i < n; i++) { x[i] = q[2 * i]!; y[i] = q[2 * i + 1]!; }
            const set = f % 4 === 1 ? long : faint, row = set[Math.floor(unit(id, 6) * set.length)]!; let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!); page.ribbon(K.strokes, row, { x, y, w, n }, 0, Math.max(1, Math.round(len / (h * 11))), mode.ink, amp, bite); }
          else page.stroke(byHand(q, pen * near * (f ? .9 + .8 * unit(id, 7) : 3.4) * Math.sqrt(amp), id, 1.6), mode.ink, 1, bite); }); } } }
  // Dry media lay the glow of the disc first, with the side of the stick, along the way things go round.
  if (dry && !ask.linesOnly) for (let k = 0; k < 130; k++) { const id = name(1300, k), r = .12 + 2.1 * unit(id, 1) ** 1.35, a0 = 6.283 * unit(id, 2), wide = .45 + .7 * unit(id, 3), at = (s: number): [number, number, number] => [r * Math.cos(a0 + wide * s), r * Math.sin(a0 + wide * s), 0]; line(at, 50, (q, c, d) => { const amp = Math.min(1, Math.max(0, (c * 1.15 - .12 - .75 * unit(id, 4)) / .25)); if (!amp) return; sideStroke(page, broad(K.hand ?? null, q, pen * Math.min(1.3, e.dist / d) * (12 + 14 * unit(id, 5)), id), .34 * Math.sqrt(amp), mode.id === 'pencil' ? col(3) : mode.ink, id); }); }
  // The bar is one dark mass: short dashes along it, thicker towards the middle, bending into the arms.
  if (!ask.dotsOnly && !ask.linesOnly && g.bar) for (let k = 0; k < 520; k++) { const id = name(1400, k), g1 = Math.sqrt(-2 * Math.log(unit(id, 1))) * Math.cos(6.283 * unit(id, 2)), a = (2 * unit(id, 3) - 1) * (1.02 - .12 * unit(id, 6)), run = .05 + .11 * unit(id, 4), c0 = Math.cos(g.barTurn), s0 = Math.sin(g.barTurn), tilt = .5 * (unit(id, 7) - .5), at = (s: number): [number, number, number] => { const q = a + run * (s - .5), u = q * g.bar, v = g.bar * (.075 * g1 * (1.15 - .35 * Math.abs(a)) + run * (s - .5) * tilt); return [c0 * u - s0 * v, s0 * u + c0 * v, 0]; }; line(at, 8, (q, _c, d) => page.stroke(byHand(q, pen * Math.min(1.3, e.dist / d) * (1.4 + 2.6 * unit(id, 5) * (1 - .5 * Math.abs(a))), id, 1.2), mode.colour || ask.colour ? col(3) : mode.ink, 1, bite)); }
  // Far galaxies: the owner's own small ones, few, at the edge of the page. They stand in the sky.
  if (!ask.dotsOnly && !ask.linesOnly && K.whole) { const fit = (K.whole.meta.src as string[]).map((q, i) => ({ q, i })).filter(a => /^(AS|AF|SC|SR|AB)-|^D583(5-([3-9]|1[0-3])|6-([134568]|10|12|13))$/.test(a.q)).map(a => a.i); for (let k = 0; k < 420; k++) { const id = name(1500, k), z = 2 * unit(id, 1) - 1, t = 6.283 * unit(id, 2), q = Math.sqrt(1 - z * z), [x, y, d] = project({ ...e, look: [0, 0, 0], dist: 0 }, q * Math.cos(t), q * Math.sin(t), z); if (d <= 0 || x < 30 || y < 30 || x > e.w - 30 || y > e.h - 30 || L[Math.floor(y) * e.w + Math.floor(x)]! > .05) continue; const r = pen * (15 + 26 * unit(id, 5) ** 2), a = 6.283 * unit(id, 7); page.stamp(K.whole, fit[Math.floor(unit(id, 6) * fit.length)]!, x, y, r * Math.cos(a), r * Math.sin(a), -r * Math.sin(a), r * Math.cos(a), mode.ink, .9, bite); } }
  for (let i = 0; i < A.n; i++) { if (!S[i] || ask.linesOnly) continue; const id = A.id[i]!, s = grown(A.rank[i]! / T[i]!, cells.at(X[i]!, Y[i]!)); if (!s) continue; kept++; const side = S[i]! * Math.sqrt(s); sizes.push([i, side * side]); if (X[i]! < 12 || Y[i]! < 12 || X[i]! > e.w - 12 || Y[i]! > e.h - 12) fresh.add(i);
    if (F[i] === 2) { const a = (unit(id, 22) - .5) * .7, k = side * 1.15; page.stamp(K.stars, star[i]!, X[i]!, Y[i]!, k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), col(A.heat[i]!), 1, bite); }
    else if (K.hand && unit(id, 40) > K.own) { const pt = F[i] ? 8 : 3.2 + 2 * unit(id, 41), b = K.hand.dot(pt, id); page.blot(b, X[i]!, Y[i]!, side * .425 * (b.size / pt), unit(id, 22) * 6.283, col(A.heat[i]!), 1, bite); }
    else { const pool = F[i] ? K.large : K.small, c = F[i] ? pool[Math.floor(unit(id, 21) * pool.length)]! : K.small[face[i]!]!, a = unit(id, 22) * 6.283, k = side * 32 / set[c]!; page.stamp(K.dots, c, X[i]!, Y[i]!, k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), col(A.heat[i]!), 1, bite); } }
  // The heart: one of the owner's core drawings, as large as the place where dots would run together anyway. It lies in the plane and turns with it.
  if (!ask.dotsOnly && !ask.linesOnly) { const [x, y, d] = project(e, 0, 0, 0); if (d > 0 && x > 0 && y > 0 && x < e.w && y < e.h) { const k = Math.min(3.4 * (g.bar ? .2 : .17) * e.focal / d, 190 * pen), ci = Math.max(.7, Math.abs(Math.cos(e.incl))), a = -e.az, q = K.cores.meta.style as string[], ids = K.cores.meta.src as string[], solid = ['K1-1', 'K1-6', 'K2-1', 'K2-7', 'K2-8', 'K1-10'].map(k => ids.indexOf(k)).filter(k => k >= 0); void q; const i = solid[name(g.anchors.id[0]!, 5) % solid.length]!, ca = Math.cos(a), sa = Math.sin(a); page.stamp(K.cores, i, x, y, k * ca, k * sa * ci, -k * sa, k * ca * ci, mode.colour || ask.colour ? mode.inks[mode.id === 'pencil' ? 3 : 1]! : mode.ink, 1, bite); } }
  if (dry) settle(page, K.tooth, 512, dry);
  return { page, L, cover, kept, X, Y, sizes, fresh };
}
export function toneError(page: InkPage, cover: Float32Array, box = 24) { let se = 0, n = 0; for (let y = 0; y + box <= page.h; y += box) for (let x = 0; x + box <= page.w; x += box) { let d = 0; for (let v = 0; v < box; v++) for (let u = 0; u < box; u++) { const o = (y + v) * page.w + x + u; d += page.ink[4 * o + 3]! - cover[o]!; } se += (d / box ** 2) ** 2; n++; } return Math.sqrt(se / n); }
export { compose, MODES };
