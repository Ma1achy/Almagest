/**
 * Under the hide of a Kiln, an imagined silicone creature (alien.py of cloud/inner-zoom, line by line; imaginedLife, off by default). It burns silicon-rich gas at its pores and draws the melted
 * silica out as tubes (hide.ts). The body's liquid is an oil, so its cells are a foam of drops walled in rubber, stiffened by glass, and all of it ends in silicon, oxygen and methyl. um, the
 * leaves nm, atoms angstrom.
 */
import { deep, ink, project, type Atoms, type Element } from '../cell/dense';
import { cells, fbm, latticeNoise, soft, u01, vhash } from '../noise';
import { blur, clip, counts, filtered, gradient, mean, percentiles, std } from '../numpy';
import { relief } from './sea';
import { LAM, type Picture, type Window } from '../view/scope';
import { add, cross, dot, len, scale, unit, type V } from '../view/z';

const { sin, cos, sqrt, exp, abs, hypot, max, min, floor, atan2, PI } = Math, SEED = 41;
const each = (p: Window, f: (x: number, y: number, o: number) => void): void => { const px = p.field / p.w; for (let j = 0, o = 0; j < p.h; j++) for (let i = 0; i < p.w; i++, o++) f((i + 0.5 - p.w / 2) * px + p.cx, (p.h / 2 - j - 0.5) * px + p.cy, o); };
const bell = (x: number) => exp(-x * x);
/** Smoke of burnt silicon: round glass beads that froze as they touched, laid in heaps; three sizes over one another. */
function soot(x: number, y: number, px: number, R0: number, seed: number, share: number): number {
  let h = 0; const heap = fbm(x / (R0 * 14), y / (R0 * 14), seed + 70, 2) > -0.1 ? 1.4 : 0.6;
  for (let k = 0; k < 3; k++) {
    const R = R0 * [1, 0.55, 0.30][k]!, sh = k === 2 ? share * 0.9 : share; if (R < px * 0.7) continue;
    for (let l = 0; l < 2; l++) { const { d1, I, J } = cells(x / (R * 2.1) + 0.37 * l, y / (R * 2.1) + 0.61 * l, seed + 7 * k + 3 * l, 0.45), r = R * (0.34 + 0.23 * vhash(I, J, seed + 50 + k + l)), d = d1 * R * 2.1; if (d < r && vhash(I, J, seed + 60 + k + l) < sh * heap) h = max(h, h * 0.55 + r * 0.7 + sqrt(r * r - d * d)); }
  }
  return h;
}
/** Where the two old pictures of the glass have their middle. */
export const SMOKE = [-14, 8] as const;
/** The outside of a tube, one height at every size: ridges along the pull, a crack that ran and stopped, beads of smoke of three sizes stuck on and on one another. */
export function glassSkin(p: Window, per = 130): Picture {
  const px = p.field / p.w, h = new Float64Array(p.w * p.h), ca = cos(0.42), sa = sin(0.42);
  each(p, (x, y, o) => {
    const u = x * ca + y * sa, v = y * ca - x * sa; let z = -v * v / 2600 + 0.9 * fbm(u / 160, v / 7, 501, 5, px / 7) + 0.35 * fbm(u / 60, v / 2.2, 503, 4, px / 2.2);
    if (u < 70) { const c = v - 34 - 9 * fbm(u / 40, 0, 505, 4); z -= 9 * bell(c / (1.1 + 0.4 * px)) + 0.5 * soft(0, 40, c); }
    z += soot(x, y, px, 2.4, 507, 0.22) + soot(x, y, px, 0.62, 517, 0.85) * soft(-0.35, 0.35, fbm(x / 22, y / 22, 509, 3));
    if (px < 0.06) z += 0.6 * soot(x, y, px, 0.13, 537, 0.95) + 0.010 * fbm(x / 0.05, y / 0.05, 539, 3, px / 0.05); h[o] = z;
  });
  return relief(h, p.w, p.h, px, per, 3, 0.55, 1.15);
}

/** Width of a cell, one for every picture. */
const CELL = 11, ORANGE = [0.20, 0.33, 0.475] as const;
interface Foam { /** To the wall's middle. */ e: number; I: number; J: number; vx: number; vy: number }
export function foam(x: number, y: number, seed: number): Foam {
  const s = CELL, X = x / s / 1.3, Y = y / s / 1.3, wx = x + 0.16 * s * fbm(X, Y, seed + 9, 3), wy = y + 0.16 * s * fbm(X, Y, seed + 19, 3), { d1, d2, I, J, vx, vy } = cells(wx / s, wy / s, seed, 0.8); return { e: (d2 - d1) * s * 0.5, I, J, vx: vx * s, vy: vy * s };
}
/** The place near 0, 0 that lies so far from its cell's middle. */
function placed(seed: number, x: number, y: number): readonly [number, number] { let a = 0, b = 0; for (let i = 0; i < 30; i++) { const v = foam(a, b, seed); a -= 0.5 * (v.vx - x); b -= 0.5 * (v.vy - y); } return [a, b]; }
/** The old picture of the slice was so wide; its needles were strewn over that. */
const SLICE = 85, NEEDLES = 420;
/** Of the slice: a place in one of its cells that lies there as the middle of the section lies in its own. */
export const sliceAt = (): readonly [number, number] => placed(551, 0.8, 0.45);
/** A slice of living hide 8 um thick between crossed polarisers: rubber under strain and the glass needles in its walls turn the light; the oil does not. */
export function sliceLight(p: Window): Picture {
  const { w, h, cx, cy } = p, px = p.field / w, n = w * h, e = new Float64Array(n), core = new Float64Array(n), st = new Float64Array(n), lies = new Float64Array(n), need = new Uint8Array(n), a = new Float64Array(3 * n), tall = SLICE * 0.75;
  each(p, (x, y, o) => { const f = foam(x, y, 551), t = 6 * vhash(f.I, f.J, 561); e[o] = f.e; core[o] = exp(-((hypot(f.vx + 0.4, f.vy + 0.2) / (1.75 + 0.2 * vhash(f.I, f.J, 557))) ** 6)); st[o] = core[o]! * sin((f.vx * cos(t) + f.vy * sin(t)) * 4.6) ** 2 * 0.42; });
  const [gy, gx] = gradient(blur(e, w, h, 1.2 / px), w, h), an = gy.map((v, i) => atan2(v, gx[i]!)), wall = (v: number) => soft(1.2, 0.6, v);
  // Needles, strewn over rooms as wide as the old picture that repeat.
  for (let I = floor((cx - p.field / 2 - 6) / SLICE + 0.5); I <= floor((cx + p.field / 2 + 6) / SLICE + 0.5); I++) for (let J = floor((cy - h * px / 2 - 6) / tall + 0.5); J <= floor((cy + h * px / 2 + 6) / tall + 0.5); J++) for (let i = 0; i < NEEDLES; i++) {
    const X = (u01(SEED, 1, i, 1) - 0.5 + I) * SLICE, Y = (u01(SEED, 1, i, 2) - 0.5 + J) * tall, q = Math.trunc(w / 2 + (X - cx) / px), r = Math.trunc(h / 2 - (Y - cy) / px); let deepIn: number, way: number;
    if (q >= 0 && r >= 0 && q < w && r < h) { deepIn = wall(e[r * w + q]!); way = an[r * w + q]!; } else if (abs(X - cx) > p.field / 2 + 6 || abs(Y - cy) > h * px / 2 + 6) continue; else { const at = (x: number, y: number) => foam(x, y, 551).e; deepIn = wall(at(X, Y)); way = atan2(at(X, Y - 0.2) - at(X, Y + 0.2), at(X + 0.2, Y) - at(X - 0.2, Y)); }
    if (deepIn < 0.3) continue;
    const t = way + 1.57 + 0.35 * (u01(SEED, 1, i, 3) - 0.5), L = 2 + 3.6 * u01(SEED, 1, i, 4), ct = cos(t), s = sin(t), R = (L + 0.5) / px + 1, mx = w / 2 + (X - cx) / px, my = h / 2 - (Y - cy) / px;
    for (let y = max(0, floor(my - R)); y < min(h, my + R); y++) for (let x = max(0, floor(mx - R)); x < min(w, mx + R); x++) { const dx = (x + 0.5 - mx) * px, dy = (my - y - 0.5) * px, u = dx * ct + dy * s, v = dy * ct - dx * s; if (abs(v) < 0.42 * clip(1 - (u / L) ** 2, 0, 1)) { need[y * w + x] = 1; lies[y * w + x] = t; } }
  }
  each(p, (x, y, o) => {
    // Glass has no axis: it stays dark but for a breath of strain.
    const m = wall(e[o]!), R = need[o] ? 7 : 150 * m * (1 + 0.4 * fbm(x / 2.4, y / 2.4, 553, 3)) + 6, turn = sin(2 * ((need[o] ? lies : an)[o]! - 0.5)) ** 2, fl = 0.7 + 0.5 * (0.5 + 0.5 * fbm(x / 1.2, y / 1.2, 559, 4, px / 2.4));
    for (let k = 0; k < 3; k++) a[3 * o + k] = exp(-(0.35 * m + 0.9 * core[o]!) * ORANGE[k]!) * 0.075 * fl + turn * sin(PI * R / [610, 550, 465][k]!) ** 2 * [1, 0.93, 0.80][k]! * 0.95 + st[o]! * [0.95, 0.55, 0.22][k]!;
  });
  LAM.forEach((l, k) => { const b = new Float64Array(n); for (let i = 0; i < n; i++) b[i] = a[3 * i + k]!; blur(b, w, h, 0.21 * l / 0.9 / px).forEach((v, i) => { a[3 * i + k] = 1 - exp(-1.7 * v); }); });
  return { w, h, a: counts(a, 420, 5).map(v => clip(v, 0, 1) ** 0.72) };
}
let middle: readonly [number, number] | undefined;
/**
 * A cell in thin section. Its book: sheets of ladder-like silicon chains, wound like a scroll, 2.2 nm a leaf in books of 60 (OURS). Drops of what will not mix with oil are the workshops. No stain
 * needed: silicon stops electrons better than carbon does.
 */
export function section(p: Window, seed = 6): Picture {
  const { w, h } = p, px = p.field / w, [ax, ay] = middle ??= placed(571, 0, 0), a = new Float64Array(w * h), drops = Array.from({ length: 26 }, (_, i) => ({ x: (u01(SEED, 3, i, 1) - 0.5) * 16, y: (u01(SEED, 3, i, 2) - 0.5) * 12, R: 0.10 + 0.22 * u01(SEED, 3, i, 3), k: 1 + 0.5 * u01(SEED, 3, i, 4) }));
  each(p, (x, y, o) => {
    const { e, vx, vy } = foam(x + ax + 0.80, y + ay + 0.45, 571), wall = soft(0.95, 0.80, e); let v = 0.20 + 0.04 * fbm(x / 0.12, y / 0.12, 573, 5, px / 0.12) + wall * (0.30 + 0.10 * fbm(x / 0.06, y / 0.06, 575, 4, px / 0.06)) + 0.35 * bell((e - 0.83) / max(0.022, px * 0.7)) + 0.28 * bell((e - 0.74) / max(0.012, px * 0.6)) * min(1, 0.012 / px * 1.4);
    const r = hypot(vx + 0.4, (vy + 0.2) * 1.15), th = atan2(vy + 0.2, vx + 0.4), q = r + 0.09 * fbm(cos(th) * 1.5, sin(th) * 1.5 + 3, 577, 3), sc = q / 0.135 - th / (2 * PI), core = soft(1.75, 1.70, q) * soft(0.25, 0.3, q), leaf = 0.5 + 0.5 * cos(2 * PI * sc);
    v = v * (1 - core) + core * (0.24 + 0.44 * leaf ** 0.8 + (px < 0.004 ? 0.10 * cos(2 * PI * sc * 12) : 0));
    const c = cells(x / 0.92, y / 0.92, 581, 0.40), { I, J } = c, wx = c.vx, wy = c.vy, R = 0.10 + 0.17 * vhash(I, J, 583), d = c.d1 * 0.92, on = vhash(I, J, 585) < 0.55 && hypot(x - wx * 0.92 + 1.2, (y - wy * 0.92 + 0.65) * 1.15) > 2.05 + R && e > 0.97;
    if (on) { if (d < R) v = 0.10 + 0.16 * soft(0.35, 0.1, cells(x / 0.05, y / 0.05, 587).d1) + 0.02 * fbm(x / 0.02, y / 0.02, 589, 3, px / 0.02); v += 0.42 * bell((d - R) / max(0.010, px * 0.6)) * min(1, 0.010 / px * 1.5); }
    else if (e > 1 && q > 1.85) v += 0.28 * soft(0.20, 0.10, cells(x / 0.17, y / 0.17, 591).d1);
    if (wall) for (const b of drops) { const s = hypot(x - b.x, (y - b.y) * b.k); if (s < b.R + px) { const k = soft(b.R + px, b.R - px, s) * wall; v = v * (1 - k) + k * 0.95; } }
    a[o] = v;
  });
  const t = counts(blur(a, w, h, 0.0015 / px).map(v => exp(-1.35 * v)), 420, seed), out = new Float64Array(3 * w * h); t.forEach((v, i) => { const q = clip((v - 0.24) / (0.86 - 0.24), 0, 1); out[3 * i] = out[3 * i + 1] = q; out[3 * i + 2] = 0.985 * q; }); return { w, h, a: out };
}
/** How the leaves lie in the middle of the section, radians: along the scroll's turn there. */
export const leafTurn = (): number => atan2((0.45 + 0.2) * 1.15 ** 2, 0.80 + 0.4) - PI / 2;
/** The edge of the scroll at full resolution: leaves 2.2 nm apart, in books; rungs of the ladder as a finer beat along them, with faults. nm. */
export function leaves(p: Window, seed = 8): Picture {
  const { w, h } = p, px = p.field / w, f = new Float64Array(w * h);
  each(p, (x, y, o) => {
    const Y = y + 26 * sin(x / 210 + 0.4) + 1.1 * soft(-4, 4, x - 24 - 0.3 * y), n = floor(Y / 2.2), u = Y / 2.2 - n, gap = n + 7 - floor((n + 7) / 24) * 24 > 21; let v = gap ? 0 : bell((u - 0.5) / 0.17) * (px < 0.3 ? 1 + 0.55 * cos(2 * PI * (x + 6 * vhash(n, 0, 601)) / 0.78) : 1);
    if (latticeNoise(x / 14, n, 603) <= -0.72) v = 0; if (gap) v += 0.35 * abs(fbm(x / 1.6, y / 1.6, 605, 3, px / 1.6)); f[o] = v + 0.30 * fbm(x / 5, y / 5, 607, 3);
  });
  const m = mean(f), seen = filtered(f.map(v => v - m), w, h, (fy, fx) => { const k = (fx * fx + fy * fy) / px / px; return sin(PI * 0.00197 * 420 * k + 0.10) * exp(-k * 0.16); }), sd = std(seen), img = blur(counts(seen.map(v => 1 - 0.16 * v / sd), 40 * px * px * 40 + 6, seed), w, h, 0.16 / px), M = mean(img), s = std(img), a = new Float64Array(3 * w * h);
  img.forEach((v, i) => { a[3 * i] = a[3 * i + 1] = a[3 * i + 2] = clip(0.5 + (v - M) / s * 0.18, 0, 1); }); return { w, h, a };
}

/** Chains grown by bond lengths and angles with seeded turns, steered away from what is already there (matter.py, siloxane). Si-O 1.64, Si-C 1.87, O-Si-O 110, Si-O-Si 145 degrees (PRIOR). */
export function siloxane(size: V, chains: number, seed = 3): Atoms {
  const half = scale(size, 0.5), E: Element[] = [], P: V[] = [], grid = new Map<string, { q: V; c: number; t: number }[]>(), key = (p: V) => p.map(x => floor(x / 3.2)) as V, keep = (p: V, c: number, t: number) => { const k = key(p).join(), l = grid.get(k); if (l) l.push({ q: p, c, t }); else grid.set(k, [{ q: p, c, t }]); }, rad = PI / 180;
  const place = (a: V, b: V, c: V, r: number, th: number, ph: number): V => { const u = unit(add(c, b, -1)), n0 = cross(add(b, a, -1), u), n = scale(n0, 1 / (len(n0) + 1e-12)), m = cross(n, u); return add(c, add(scale(u, -cos(th)), add(scale(m, cos(ph)), n, sin(ph)), sin(th)), r); };
  const clash = (p: V, ch: number, t: number) => { const [i, j, k] = key(p); let w = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const q of grid.get([i + a, j + b, k + c].join()) ?? []) if (q.c !== ch || abs(q.t - t) >= 3) w += max(0, 3.6 - len(add(p, q.q, -1))) ** 2; return w; };
  for (let ch = 0; ch < chains; ch++) {
    const c0 = [0, 1, 2].map(i => (u01(seed, ch, i, 1) - 0.5) * 1.5 * size[i]!) as V, v = unit([0, 1, 2].map(i => u01(seed, ch, i, 2) - 0.5) as V); let a = add(c0, v, -3), b = add(add(c0, v, -1.6), [0.4, 0.1, 0]), c = c0, silicon = false;
    for (let t = 0; t < 120; t++) {
      let w = Infinity, p = c; for (let q = 0; q < 14; q++) { const at = place(a, b, c, 1.64, (silicon ? 110 : 145) * rad, 2 * PI * u01(seed, ch, t, q, 3)), out = [0, 1, 2].reduce((g, i) => g + max(abs(at[i]!) - half[i]! * 1.15, 0) ** 2, 0), is = clash(at, ch, t) + 0.02 * out + 0.3 * u01(seed, ch, t, q, 4); if (is < w) { w = is; p = at; } }
      silicon = !silicon; P.push(p); E.push(silicon ? 'Si' : 'O'); keep(p, ch, t); a = b; b = c; c = p;
      if (silicon || t <= 1) continue;
      // Two methyls on the silicon before.
      const si = b, x = unit(add(a, si, -1)), y = unit(add(c, si, -1)), m = unit(scale(add(x, y), -1)), n = unit(cross(x, y));
      for (const sg of [-1, 1]) { const d = add(scale(m, cos(55 * rad)), n, sg * sin(55 * rad)), cc = add(si, d, 1.87), u = unit(cross(d, add(m, n, 0.3))), z = cross(d, u), ph = 6.28 * u01(seed, ch, t, sg, 9); P.push(cc); E.push('C'); keep(cc, ch, t); for (let j = 0; j < 3; j++) { const g = ph + j * 2.0944; P.push(add(add(cc, d, 0.363), add(scale(u, cos(g)), z, sin(g)), 1.028)); E.push('H'); } }
    }
  }
  const inside = P.map(p => p.every((x, i) => abs(x) < half[i]!)); return { E: E.filter((_, i) => inside[i]), P: P.filter((_, i) => inside[i]) };
}
interface Oil { chains: Atoms; /** That silicon and what it holds, its two oxygens up in the picture. */ one: Atoms; /** The middle of the old picture of the chains, from where the silicon the way ends at is seen in it. */ mid: V }
/** The eye of that picture stands so high over it. */
const HIGH = 34;
let kept: Oil | undefined;
export function oil(): Oil {
  if (kept) return kept;
  const { E, P } = siloxane([30, 26, 9], 7), c = P.filter((_, i) => E[i] === 'Si').reduce((a, b) => dot(b, b) < dot(a, a) ? b : a), o = P.filter((_, i) => E[i] === 'O').map(p => add(p, c, -1)).sort((a, b) => dot(a, a) - dot(b, b)), e1 = unit(add(o[0]!, o[1]!)), d = add(o[0]!, o[1]!, -1), e2 = unit(add(d, e1, -dot(d, e1))), e3 = cross(e2, e1), Q = P.map((p): V => { const q = add(p, c, -1); return [dot(q, e2), dot(q, e1), dot(q, e3)]; }), near = Q.map(q => len(q) < 3.2);
  return kept = { chains: { E, P }, one: { E: E.filter((_, i) => near[i]), P: Q.filter((_, i) => near[i]) }, mid: scale([-c[0], -c[1], 0], HIGH / (HIGH - c[2])) };
}
/** The oil round the leaves: silicon, oxygen, silicon, with methyls. */
export function chains(p: Window): Picture { const { field: A, w, h } = p, { chains: all, mid } = oil(), a = project(all, A, w, h, HIGH, 0.05, p.cx - mid[0], p.cy - mid[1]).map(x => Math.log1p(x / 0.5)); return { w, h, a: ink(a, percentiles(a, [99.8])[0]!) }; }
/** One silicon: two oxygens, two carbons, one behind the other; then inside it, the same atom as in sand; and the same nucleus. */
export function silicon(p: Window): Picture {
  const { one } = oil(), { field: A, w, h, cx, cy } = p; if (A < 0.4) return deep(one, 'Si', A, w, h, cx, cy);
  const u = clip(Math.log(A / 0.9) / Math.log(6 / 0.9), 0, 1), a = project(one, A, w, h, u > 0 ? 26 / u : 0, 0, cx, cy), t = a.map(x => Math.log1p(x / 0.6)), s = ink(t, percentiles(t, [99.85])[0]!), k = clip((3 - A) / (3 - 0.9), 0, 1); if (!k) return { w, h, a: s };
  const low = a.reduce((x, y) => min(x, y)), d = ink(a.map(x => Math.log(max(x, 1e-300) / max(low, 1e-300)))); return { w, h, a: s.map((x, i) => x * (1 - k) + k * d[i]!) };
}
