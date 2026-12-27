/**
 * Land as a pen draws it: by leaving out. Light is bare paper. Ink goes, in this order, to the one dark mass, to shade near by, to edges, to shade far off; and it
 * is a budget: a share of the page, solved for the frame. On a dark board the same rules hold for light instead of shade.
 */
import { hatch, outline, type P3, type Pen, type Skin } from '../../src/engine/drawn/marks/hatch';
import { byHand } from '../../src/engine/drawn/hand';
import { name, noise3, unit } from '../../src/engine/drawn/placement/chance';
import { add, cross, dot, norm, smooth, clumpNormal, type Clump, type Tree, type V } from './solid';
import { calm, clumpSkin, dryOf, finish, ridges, stick, type Setup } from './draw-solid';
import type { LandScene } from './scenes';

/** How much ink: 0 sparse, 0.5 as usual, 1 full; and the share of the page it may cover by a low sun. */
export const AMOUNT = { sparse: 0, middle: .5, full: 1 } as const;
export const shareOf = (ink: number) => .06 + .045 * ink;
export const inkOf = (s: Setup) => { let a = 0; const q = s.page.ink; for (let i = 3; i < q.length; i += 4) a += q[i]!; return a / (q.length / 4); };

/** Draws until the ink on the page is what was asked for. Edges cost what they cost; shade is what gives way. */
export function drawLand(make: () => Setup, S: LandScene, ink: number = AMOUNT.middle, held?: number): Setup & { spent: number; gain: number } {
  let gain = held ?? 1, s = make(); const goal = shareOf(ink) * s.page.press; if (held) { once(s, S, gain, ink); return { ...finish(s), spent: goal, gain }; } /* in motion the shade must not breathe */ for (let k = 0; k < 4; k++) { s = make(); once(s, S, gain, ink); const spent = inkOf(s); if (Math.abs(spent / goal - 1) < .08 || k === 3) return { ...finish(s), spent, gain }; gain = Math.min(2.5, Math.max(.15, gain * (goal / spent) ** 1.3)); } return { ...s, spent: inkOf(s), gain };
}

function once(s: Setup, S: LandScene, gain: number, grade: number) {
  const L = s.look, { w, h } = L, P = s.pen, l = S.land, eye = s.eye, light = s.mode.light, far = (d: number) => Math.exp(-d / 900), pen: Pen = { length: 30 * P, width: 1.3 * P, ink: s.ink, bite: s.bite, bend: .9 };
  const seen = S.trees.map(t => { const c: V = [t.at[0], t.at[1], t.at[2] + t.tall * .64], [x, y, z] = eye.see(c); return { t, c, x, y, z, px: z > 1 ? t.tall * eye.focal / z : 0 }; }).filter(q => q.px > 5 && q.x > -q.px && q.x < w + q.px), first = seen.reduce((a, b) => b.px > a.px ? b : a, seen[0]!), subject = (p: V) => Math.exp(-(((p[0] - first.c[0]) ** 2 + (p[1] - first.c[1]) ** 2) / (2.2 * first.t.tall) ** 2));
  // Shade and shadow, softened over a few pixels: the only tone there is.
  const lit = calm(L.direct.map(v => v > .03 ? 1 : 0) as Float32Array, w, h, L.item, 2), want = new Float32Array(w * h), up = norm(add(S.sun, [0, 0, .5]));
  const top = new Float32Array(w * h), below = new Float32Array(w * h); for (let x = 0; x < w; x++) { let r = 0, y0 = 0, last = 0; for (let y = 0; y < h; y++) { const i = y * w + x; if (L.item[i] !== 2) { last = 0; continue; } const d = L.dist[i]!; if (!last || last > 1.06 * d) { r = d; y0 = y; } last = d; top[i] = r; below[i] = (y - y0) / h; } } const ridge = calm(top, w, h, L.item, 5), under = calm(below, w, h, L.item, 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, it = L.item[i]!, d = L.dist[i]!; if (it < 0 || it === 6) continue; const p = add(eye.eye, eye.ray(x + .5, y + .5), d), rag = .7 * noise3(33, p[0] / (.012 * d), p[1] / (.03 * d), 0), shade = light ? lit[i]! * .75 : it === 3 ? 1 - lit[i]! : smooth(.3, .7, 1 - lit[i]! + rag * smooth(0, .4, lit[i]!) * smooth(1, .6, lit[i]!)); let c = 0;
    if (it === 2) { const hill = smooth(250, 420, ridge[i]!), hang = 1 - hill * (1 - (.3 + .7 * Math.exp(-under[i]! / .045))); c = shade * ((.4 + .2 * grade) * far(d) * (1 - hill) + hill * hang * (.3 + .12 * grade) * smooth(1900 + 1100 * grade, 1500 + 1000 * grade, ridge[i]!) * Math.exp(-d / 3200) + .3 * subject(p)); }
    else if (it === 1) { const deep = -l.at(p[0], p[1]), edge = 1 - smooth(.1, 1.4 + 2 * grade, deep), dark = smooth(.62, .4, L.light[i]!); c = (light ? .1 : 1) * Math.max(.4 * edge, (.1 + .32 * grade) * dark * (noise3(31, p[0] / 60, p[1] / 14, 0) > .1 - .5 * grade ? 1 : 0)); }
    else if (it === 3) { let q = seen[0]!, best = 1e9; for (const t of seen) { const e = (t.c[0] - p[0]) ** 2 + (t.c[1] - p[1]) ** 2 + (t.c[2] - p[2]) ** 2; if (e < best) { best = e; q = t; } } const m = norm(add(p, q.c, -1)), away = smooth(-.35, .75, -dot(m, up)), own = clumpish(p, q.t), under = smooth(-.2, .8, -dot(own, up)); c = light ? smooth(.1, .9, dot(m, up)) * .7 : (.62 * away + .38 * away * under) * (.36 + .16 * grade + .34 * subject(p)); if (!light && q.px > 60 && noise3(35, p[0] / 2.2, p[1] / 2.2, p[2] / 2.2) > -.1) c = Math.max(c, .085 / gain); }
    want[i] = Math.min(it === 3 ? .8 : .72, c * gain); }
  const see = (item: number) => (x: number, y: number, f: number) => { const i = Math.floor(y) * w + Math.floor(x), d = L.dist[i]!; return L.item[i] === item && Math.abs(d - f) < (item === 3 ? .004 * f + .15 : .03 * f + .02) ? want[i]! : -1; };
  // Shade lies across the shadow on flat ground and runs down where the ground is steep.
  const across: V = norm([S.sun[1], -S.sun[0], 0]), run = (a: number) => (_: P3, n: P3): P3 => { const st = Math.hypot(n[0], n[1]), k = smooth(.12, .4, st), down: V = st > .01 ? [n[0] / st, n[1] / st, 0] : [0, 0, 0], sgn = dot(down, across) < 0 ? -1 : 1, d = norm(add([across[0] * (1 - k) * sgn, across[1] * (1 - k) * sgn, 0], down, k)), t = norm(add(d, n, -dot(d, n))), b = cross(n, t); return norm(add([t[0] * Math.cos(a), t[1] * Math.cos(a), t[2] * Math.cos(a)], b, Math.sin(a))); };
  const skin = (item: number, ways: Skin['ways']): Skin => ({ roots: [{ u: -.5, v: -.5, size: 1, id: 700 + item }], place: (u, v) => [u * l.size, v * l.size, Math.max(0, l.at(u * l.size, v * l.size))], normal: p => item === 1 ? [0, 0, 1] : l.slope(p[0], p[1]), snap: p => [p[0], p[1], Math.max(0, l.at(p[0], p[1]))], scale: l.size, nearest: 7, ways, want: see(item) }), reach = (z: number): [number, number] => [.38 + .9 * Math.exp(-z / 420), Math.max(.52, .6 + .55 * Math.exp(-z / 260))];
  if (dryOf(s)) { hatch(s.page, eye, skin(2, [run(.25)]), { ...pen, length: 120 * P, width: 22 * P, lay: stick(s, .5), covers: .5, most: .75, step: 5, size: z => [reach(z)[0], .35 + .75 * Math.exp(-z / 500)] }); hatch(s.page, eye, skin(1, [() => [1, 0, 0]]), { ...pen, length: 150 * P, width: 11 * P, lay: stick(s, .4), covers: .6, step: 5, bend: 1.2 }); pen.width *= 1.7; }
  const ground = skin(2, [run(.25), run(.95)]); hatch(s.page, eye, light ? { ...ground, want: (x, y, f) => { const c = ground.want(x, y, f); return c < 0 ? c : c * .09; } } : ground, { ...pen, size: reach });
  hatch(s.page, eye, skin(1, [() => [1, 0, 0]]), { ...pen, length: 58 * P, width: 1.15 * P, wobble: 1.2, bend: 1.2, size: z => [.5 + .6 * Math.exp(-z / 300), Math.max(.65, .55 + .5 * Math.exp(-z / 300))] });
  if (light) for (let k = 0; k < 26; k++) { const h = name(9300, k), alt = .02 + .3 * (k / 26) ** 1.3, az = Math.atan2(S.sun[0], S.sun[1]), a0 = az + (unit(h, 1) - .62) * 1.1, wide = .25 + .3 * unit(h, 2), q: number[] = []; let lum = 0; for (let i = 0; i <= 30; i++) { const a = a0 + wide * i / 30, d: V = [Math.sin(a) * Math.cos(alt), Math.cos(a) * Math.cos(alt), Math.sin(alt)], [x, y, z] = eye.see(add(eye.eye, d, 1e5)); if (z <= 0 || x < 1 || y < 1 || x >= w - 1 || y >= h2(L) || L.item[Math.floor(y) * w + Math.floor(x)] !== -1) { if (q.length > 11) break; q.length = 0; lum = 0; continue; } q.push(x, y); lum += L.light[Math.floor(y) * w + Math.floor(x)]!; } const g = smooth(.62, .95, lum / (q.length / 2 || 1)); if (q.length > 11 && g > .05) stick(s, .34 * g)(q, 30 * P, h, 1); }
  ridges(s, [2, 1], 1.06, light ? 2.2 : 1.35);
  clouds(s, S, grade); for (const q of [...seen].sort((a, b) => b.z - a.z)) if (q.px > 60 || unit(q.t.id, 70) < .45 + .55 * grade) one(s, q.t, q.px, see(3), up, q === first);
  grass(s, S, grade);
}
const h2 = (L: { h: number }) => L.h - 1;
/** Normal of the leaf mass a point belongs to. */
const clumpish = (p: V, t: Tree) => { let b = t.clumps[0]!, best = 1e9; for (const c of t.clumps) { const e = Math.hypot(p[0] - c.at[0], p[1] - c.at[1], (p[2] - c.at[2]) / c.flat) / c.r; if (e < best) { best = e; b = c; } } return clumpNormal(p, b); };

/** The edge of a heap of round masses as one line of small bows: heavy away from the light, broken towards it. */
function edge(s: Setup, heap: Clump[], id: number, item: number, bow: number, width: number, sun: V, broken: number, keep: (nx: number, ny: number) => number = () => 1) {
  const on = heap.map(c => { const [x, y, z, d] = s.eye.see(c.at), k = s.eye.focal / z; return { x, y, z, d, a: c.r * k, b: c.r * c.flat * k * 1.02 }; }), { w, h, dist } = s.look, sx = dot(sun, s.eye.r), sy = -dot(sun, s.eye.u), sl = Math.hypot(sx, sy) || 1;
  on.forEach((c, i) => { if (c.z <= 0 || c.a < 2) return; const n = Math.max(5, 2 ** Math.round(Math.log2(6.283 * c.a / bow))), steps = 7; let q: number[] = [], heavy = 0; const go = () => { if (q.length > 7) s.page.stroke(byHand(q, width * (.65 + .75 * heavy / (q.length / 2)), name(id, i, Math.round(q[0]! * 0) + q.length), .9), s.ink, 1, s.bite); q = []; heavy = 0; };
    for (let k = 0; k <= n * steps; k++) { const b = Math.floor(k / steps) % n, f = (k % steps) / steps, u = (k / steps + .35 * (unit(name(id, i), b) - .5) * Math.sin(Math.PI * f)) / n * 6.283, lift = 1 + (item === 6 && Math.sin(u) > .2 ? .3 : 1) * (.55 + .7 * unit(name(id, i), 100 + b)) * bow / c.a * .5 * Math.sin(Math.PI * f), nx = Math.cos(u), ny = Math.sin(u), x = c.x + c.a * lift * nx, y = c.y + c.b * lift * ny, away = .5 - .5 * (nx * sx + ny * sy) / sl;
      let ok = x > 2 && y > 2 && x < w - 2 && y < h - 2 && keep(nx, ny) > unit(name(id, i), 300 + b) && !(away < .5 && unit(name(id, i), 200 + b) < broken * (1 - away) * 1.3); if (ok) for (let j = 0; j < on.length; j++) if (j !== i) { const o = on[j]!; if (((x - o.x) / o.a) ** 2 + ((y - o.y) / o.b) ** 2 < .96) { ok = false; break; } }
      if (ok) { const j = Math.floor(y - 2 * ny) * w + Math.floor(x - 2 * nx), d = dist[j]!; if (d > 0 && d < c.d - 1.3 * c.a * c.z / s.eye.focal && s.look.item[j] !== item) ok = false; if (item === 3 && d > 0 && d < c.d * .93) ok = false; }
      if (!ok) { go(); continue; } q.push(x, y); heavy += away; } go(); });
}
function one(s: Setup, t: Tree, px: number, want: Skin['want'], sun: V, first: boolean) {
  const P = s.pen, id = t.id, k = px / t.tall, W = .034 * px, crown = (x: number, y: number) => t.clumps.some(c => { const [X, Y, z] = s.eye.see(c.at), a = c.r * s.eye.focal / z; return ((x - X) / a) ** 2 + ((y - Y) / (a * c.flat)) ** 2 < .8; }), [bx, by] = s.eye.see(t.at), clear = (x: number, y: number) => { const i = Math.floor(y) * s.look.w + Math.floor(x); return x > 1 && y > 1 && x < s.look.w - 1 && y < s.look.h - 1 && !(s.look.dist[i]! > 0 && s.look.dist[i]! < s.eye.see(t.at)[3] * .9); }; void k;
  // The trunk is two edges and a few strokes on its shaded side; it goes up into the leaves and is lost there.
  const top = by - .56 * px, line = (off: number, wide: number, key: number) => { let q: number[] = []; const go = () => { if (q.length > 5) s.page.stroke(byHand(q, wide, id + key, 1.2), s.ink, 1, s.bite); q = []; }; for (let i = 0; i <= 16; i++) { const f = i / 16, y = by + (top - by) * f, x = bx + off * W * (1 + .9 * (1 - f) ** 5 - .35 * f) + .02 * px * noise3(id % 997, f * 2.2, 0, 0); if (crown(x, y) && f > .15 || !clear(x, y)) { go(); continue; } q.push(x, y); } go(); }, side = dot(sun, s.eye.r) > 0 ? -1 : 1;
  if (px < 34) { // far off: a few forms, made of the owner's own blots and one or two strokes
    const kind = Math.floor(unit(id, 80) * 4), X = bx, dark = s.mode.light ? .5 : 1, stamp = (x: number, y: number, size: number, k: number) => { if (!clear(Math.floor(x), Math.floor(y))) return; const n = Math.floor(unit(id, 81 + k) * s.K.knots.count), t = 6.283 * unit(id, 91 + k); s.page.stamp(s.K.knots, n, x, y, size * Math.cos(t), size * Math.sin(t), -size * Math.sin(t), size * Math.cos(t), s.ink, dark, s.bite); }, out = dot(sun, s.eye.r) > 0 ? -1 : 1;
    if (kind === 1) { for (let k = 0; k < 4; k++) line((k - 1.5) * 2.2, .8 + .25 * k * P, 20 + k); for (let k = 0; k < 3; k++) stamp(X + (unit(id, 60 + k) - .5) * .12 * px, by - px * (.35 + .25 * k), px * (.5 - .1 * k) * 2, k); } // a tall narrow one
    else if (kind === 2) for (let k = 0; k < 3; k++) stamp(X + (k - 1) * .3 * px, by - px * (.16 + .1 * unit(id, 60 + k)), px * .75, k); // a bush
    else { line(0, Math.max(.8, W * .7) * P, 1); for (let k = 0; k < 3 + kind; k++) stamp(X + out * px * (.1 + .16 * unit(id, 60 + k)), by - px * (.42 + .3 * unit(id, 65 + k)), px * (.5 + .4 * unit(id, 70 + k)), k); edge(s, t.clumps, id % 1e6, 3, 4.5 * P, .9 * P, sun, .7); }
    return; }
  if (px < 26) line(0, Math.max(.9, W * .8) * P, 1); else { line(side * .5, 1.7 * P, 1); line(-side * .5, .95 * P, 2); if (px > 70) for (let i = 1; i < 4; i++) line(side * (.5 - .16 * i), 1.1 * P, 2 + i); }
  const bow = Math.max(4, Math.min(12, px * .05)) * P; edge(s, t.clumps, id % 1e6, 3, bow, Math.max(.95, Math.min(1.55, px / 90)) * P, sun, first ? .12 : .25);
  // Leaves in shade: short bows that lie level and hang over the round of each mass.
  const hang = (a: number) => (_: P3, n: P3): P3 => { const d = norm([s.eye.r[0], s.eye.r[1], -.5 + a]); return norm(add(d, n, -dot(d, n))); }; t.clumps.forEach((c, i) => hatch(s.page, s.eye, clumpSkin(c, id % 1e6 * 16 + i, first ? [hang(0), hang(1.1)] : [hang(0)], want), { length: Math.max(5, bow * 1.35), width: Math.max(.95, Math.min(1.7, px / 105)) * P, ink: s.ink, bite: s.bite, step: 1.6, wobble: 1.6, most: first ? .8 : .62, bend: 1.4 }));
}
function clouds(s: Setup, S: LandScene, grade: number) { const P = s.pen, heap = S.clouds as Clump[];
  // Closed almost all round, broken where the light falls.
  edge(s, heap, 9100, 6, 34 * P, 1.15 * P, norm(add(S.sun, [0, 0, .6])), .3);
  // The underside: a few flat strokes, longest at the bottom.
  for (const [n, c] of heap.entries()) for (let k = 0; k < 2 + Math.round(2 * grade); k++) { const h = name(9200, n * 8 + k), q: number[] = [], z0 = c.at[2] - c.r * c.flat * (.72 - .17 * k - .08 * unit(h, 3)), half = c.r * (.75 - .1 * k) * (.5 + .5 * unit(h, 2)), mid = c.at[0] + c.r * .5 * (unit(h, 1) - .5); for (let i = 0; i <= 30; i++) { const [x, y, z] = s.eye.see([mid + half * (i / 15 - 1), c.at[1], z0]); if (z <= 0 || x < 1 || y < 1 || x >= s.look.w - 1 || y >= s.look.h - 1 || s.look.item[Math.floor(y) * s.look.w + Math.floor(x)] !== 6) { if (q.length > 11) break; q.length = 0; continue; } q.push(x, y); } if (q.length > 11) s.page.stroke(byHand(q, .95 * P, h, 1.2), s.ink, 1, s.bite); } }
/** Grass in a few bunches at the feet, and along the foot of the subject. */
function grass(s: Setup, S: LandScene, grade: number) { const l = S.land, P = s.pen; for (let i = 0; i < 900 * (.35 + .65 * grade); i++) { const b = name(830, Math.floor(i / 9)), h = name(831, i), a = (unit(b, 1) - .5) * 1.2, d = 16 + 90 * unit(b, 2) ** 1.8, x0 = 6 + d * Math.sin(a) + (unit(h, 1) - .5) * 1.5, y0 = -20 + d * Math.cos(a) + (unit(h, 2) - .5) * .8, z0 = l.at(x0, y0); if (z0 < .5 || noise3(832, x0 / 22, y0 / 22, 0) < .12) continue; const [x, y, z, f] = s.eye.see([x0, y0, z0]); if (z <= 0 || x < 4 || y < 14 || x > s.look.w - 4 || y > s.look.h - 2) continue; const j = Math.floor(y) * s.look.w + Math.floor(x); if (s.look.item[j] !== 2 || Math.abs(s.look.dist[j]! - f) > .06 * f + .3) continue;
  const t = Math.min(24, Math.max(3.5, .5 * s.eye.focal / z)) * (.5 + .7 * unit(h, 4)), lean = ((unit(h, 1) - .5) * 1.1 + .15) * t; s.page.stroke(byHand([x, y, x + lean * .25, y - t * .55, x + lean, y - t], 1.15 * P, h, .6), s.ink, 1, s.bite); } }
export { outline };
