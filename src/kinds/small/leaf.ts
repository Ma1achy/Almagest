/**
 * The leaf, from arm's length to the nucleus of one magnesium atom of its chlorophyll (leaf.py of cloud/inner-zoom, line by line): a living leaf against the light, its skin,
 * a pair of guard cells, one of their chloroplasts, the stacked membranes, one chlorophyll, its magnesium. Lengths in um from the old pictures' middle unless said otherwise.
 * `Window.cx, cy` move the middle; at 0 each picture is the old one.
 */
import { chlorophyll } from './matter';
import { deep, deepInk, ink, project, scale01, trace, warm, type Atoms } from './cell/dense';
import { cells, fbm, latticeNoise, soft, u01, vhash } from './noise';
import { blur, clip, counts, filtered, gradient, mean, percentiles, std } from './numpy';
import { GREEN, View, ball, type Picture, type RGB, type Window } from './view/scope';

const SEED = 21, { sin, cos, sqrt, exp, abs, floor, min, max, PI } = Math;
/** Every pixel's place: `f(x, y, i)`. */
function plane({ field, w, h, cx, cy }: Window, f: (x: number, y: number, i: number) => void): void {
  for (let j = 0, i = 0; j < h; j++) { const y = (h / 2 - j - 0.5) * field / w + cy; for (let k = 0; k < w; k++, i++) f((k + 0.5 - w / 2) * field / w + cx, y, i); }
}
const over = (p: Window, f: (x: number, y: number) => number): Float64Array => { const a = new Float64Array(p.w * p.h); plane(p, (x, y, i) => { a[i] = f(x, y); }); return a; };
const bend = (Y: number) => 2600 * sin(Y / 38000 + 0.4), BENT = bend(6000);

/** Share of vein, 0..1, by order: midrib, side veins, net, fine net. Each order's width follows what it must feed. */
export function veins(p: Window): Float64Array {
  const px = p.field / p.w, lay = (d: number, w: number) => soft(w * 1.25 + px * 0.6, w * 0.55 - px * 0.2, d) * min(1, w / (px * 0.7));
  let mx = 0, my = 0; plane(p, (x, y) => { const Y = y + 6000; my += abs(Y); mx += abs(x + 23000 + bend(Y) - BENT); });
  const n = p.w * p.h, midW = 520 - 0.004 * (my / n), sideW = 210 * (1 - 0.55 * clip(mx / n / 42000, 0, 1)), sp = 9500;
  return over(p, (x, y) => {
    const Y = y + 6000, X = x + 23000 + bend(Y) - BENT, wx = X + 900 * fbm(X / 9000, Y / 9000, 31, 3); let wy = Y + 900 * fbm(X / 9000, Y / 9000, 41, 3), out = max(0, lay(abs(X), midW));
    wy += 2600 * fbm(Math.sign(X) * 3, Y / 21000, 33, 2) + 900 * fbm(X / 13000, Y / 13000, 35, 3);
    const s = (wy - 0.62 * abs(X) - 5e-6 * X * X) / sp + (X > 0 ? 0.4 : 0);
    out = max(out, lay(abs(s - floor(s) - 0.5) * sp * 0.82, sideW));
    let c = cells(wx / 2100, wy / 2100 + 0.3 * wx / 2100, 51);
    out = max(out, lay((c.d2 - c.d1) * 2100 * 0.5, 70 * (0.55 + 0.9 * vhash(floor(c.I / 2), floor(c.J / 2), 56))) * 0.8);
    c = cells(wx / 640, wy / 640 + 0.3 * wx / 640, 61);
    const a = 6.28 * vhash(c.I, c.J, 67), ca = cos(a), sa = sin(a), { vx, vy } = c;
    // The finest end blind among the cells.
    const blind = vhash(c.I, c.J, 69) < 0.7 && vx * ca + vy * sa > -0.05 ? lay(abs(vy * ca - vx * sa + 0.05 * sin(vx * 9)) * 640, 26 * 0.55) : 0;
    return max(out, max(lay((c.d2 - c.d1) * 640 * 0.5, 26), blind) * 0.6);
  });
}
/** Under 0 on the leaf: an egg with small teeth. */
function outline(x: number, y: number): number {
  const X = x + 23000, Y = y + 6000, t = clip((Y + 62000) / 124000, 0, 1), w = 40000 * max(sin(PI * t ** 0.8), 0) ** 0.8 + 1;
  let u = Y / 3300 + 0.25 * latticeNoise(Y / 5000, 0, 17); u -= floor(u);
  const saw = 0.5 + 0.5 * sin(2 * PI * u + 0.75 * sin(2 * PI * u));
  return abs(X + bend(Y) - BENT) - w - (w > 4000 ? 800 * saw : 0) - 700 * fbm(Y / 9000, Math.sign(X), 19, 3);
}
/** Pigment and scatter of the green layer by place: cells with their chloroplasts once a pixel can tell them. */
function tissue(x: number, y: number, px: number): number {
  let m = 1 + 0.10 * fbm(x / 1500, y / 1500, 71, 4, px / 1500) + 0.16 * fbm(x / 130, y / 130, 73, 4, px / 130);
  if (px < 12) { const { d1, d2, I, J } = cells(x / 38, y / 38, 81), e = (d2 - d1) * 38 / 2, vis = clip((12 - px) / 8, 0, 1); m *= 1 - vis * (0.75 * soft(5, 0, e) + 0.35 * (vhash(I, J, 82) - 0.5)); }
  return m;
}
/** Does the leaf's edge come near this window? The old program asked only whether the picture was wider than 3 cm, and never looked at the edge closer. */
function atEdge(p: Window): boolean {
  if (p.field > 3e4) return true;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (outline(p.cx + i * p.field / 4, p.cy + j * p.field / 4) > -(p.field / 4 + 900)) return true;
  return false;
}
export function againstLight(p: Window): Picture {
  const { field, w, h, cx, cy } = p, px = field / w, n = w * h, v = veins(p), out = new Float64Array(3 * n), sun = new Float64Array(n), [gy, gx] = gradient(blur(v, w, h, max(1, 60 / px)), w, h);
  const bugs = Array.from({ length: 26 }, (_, i) => ({ x: (u01(SEED, 40, i, 1) - 0.5) * 100000, y: (u01(SEED, 40, i, 2) - 0.5) * 100000, R: 300 + 1500 * u01(SEED, 40, i, 3) ** 3 }));
  plane(p, (x, y, i) => {
    const g = tissue(x, y, px), s = sun[i] = exp(-(((x - cx) / field - 0.12) ** 2 + ((y - cy) / field - 0.16) ** 2) * 2.6), sick = soft(0.35, 0.9, fbm(x / 14000, y / 14000, 91, 4)), relief = -(gx[i]! * 0.8 + gy[i]! * -0.6); let hole = 0;
    bugs.forEach((b, k) => { const far = Math.hypot(x - b.x, y - b.y) / b.R; if (far < 2.3) hole = max(hole, soft(1.5, 0.8, far + 0.3 * fbm((x - b.x) / b.R, (y - b.y) / b.R, 600 + k, 3))); });
    for (let b = 0; b < 3; b++) {
      const od = GREEN[b]! * [1.12, 2.3, 1.2][b]! * (3.4 * g * (1 - 0.66 * v[i]!)) * (1 - 0.16 * sick) + [0.10, 0.20, 0.6][b]! * (0.5 + 0.5 * v[i]!), T = exp(-od * [1.5, 1.5, 1.35][b]!) * (1 - 0.75 * hole * [0.35, 0.75, 0.9][b]!);
      out[3 * i + b] = T * (0.13 + 1.75 * s ** 1.6) * [1.10, 1, 0.80][b]! * 3 + [0.05, 0.07, 0.09][b]! * (1 + 3.5 * clip(relief, -0.25, 1)) * 0.5;
    }
  });
  let cover: Float64Array | undefined;
  if (atEdge(p)) {
    const o = over(p, (x, y) => { let s = 0; for (const dx of [-0.33, 0, 0.33]) for (const dy of [-0.33, 0, 0.33]) s += outline(x + dx * px, y + dy * px); return s / 9; }), dim = blur(over(p, (x, y) => fbm(x / 16000, y / 16000, 95, 2)), w, h, w / 40), [ey, ex] = gradient(blur(o, w, h, 0.8), w, h, px);
    cover = o.map((v, i) => soft(px * 1.1, -px * 1.1, v / max(Math.hypot(ex[i]!, ey[i]!), 1)));
    for (let i = 0; i < n; i++) for (let b = 0; b < 3; b++) {
      const behind = [0.035, 0.05, 0.03][b]! + [0.55, 0.5, 0.3][b]! * sun[i]! ** 5 * 0.35 + 0.10 * [0.5, 0.7, 0.3][b]! * max(0, dim[i]!);
      out[3 * i + b] = (o[i]! < 0 ? out[3 * i + b]! : 0) * cover[i]! + behind * (1 - cover[i]!);
    }
  }
  for (let i = 0; i < n; i++) { const l = (out[3 * i]! + out[3 * i + 1]! + out[3 * i + 2]!) / 3; for (let b = 0; b < 3; b++) out[3 * i + b] = clip(1 - exp(-(out[3 * i + b]! + 0.06 * l) * 1.05), 0, 1) ** (1 / 2.05); }
  return { w, h, a: out, ...cover && { cover } };
}

// ---- the skin of the under side
const STO = 105, DYE: RGB = [0.05, 0.55, 0.75];
/** Distance to the wall of the cell, um. Walls wave because lobes of one cell grow into the next. */
function jigsaw(p: Window): Float64Array {
  const q = over(p, (x, y) => {
    const wx = x + 7.5 * sin(y / 4.6 + 2.6 * latticeNoise(x / 30, y / 30, 5)) + 3 * latticeNoise(x / 13, y / 13, 7), wy = y + 7.5 * sin(x / 4.9 + 2.6 * latticeNoise(x / 33, y / 33, 6)) + 3 * latticeNoise(x / 13, y / 13, 8), c = cells(wx / 58, wy / 58, 101);
    return (c.d2 - c.d1) * 29;
  }), [gy, gx] = gradient(q, p.w, p.h, p.field / p.w);
  return q.map((v, i) => v / clip(Math.hypot(gx[i]!, gy[i]!), 0.35, 3));
}
type Pore = readonly [x: number, y: number, turn: number];
/** Breathing pores. The pair at the origin is the one we go to. Their numbers are those of the old list, which grows with the picture's width. */
export function pores(field: number, reach = 0): Pore[] {
  const r = Math.trunc(field / STO / 1.6) + 2 + Math.ceil(reach / STO), out: Pore[] = [[0, 0, 0.5]];
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const x = (i + 0.5 + 0.75 * (u01(SEED, i, j, 1) - 0.5)) * STO, y = (j + 0.5 + 0.75 * (u01(SEED, i, j, 2) - 0.5)) * STO;
    if (Math.hypot(x, y) > 62) out.push([x, y, u01(SEED, i, j, 3) * 3.1416]);
  }
  return out;
}
interface Grain { s: number; u: number; q: number; R: number; z: number }
/** Chloroplasts of guard cell pair k: along the bent cell, side, size, depth. */
const grains = (k: number, n = 11): Grain[] => [-1, 1].flatMap(s => Array.from({ length: n }, (_, i) => ({ s, u: -1.15 + 2.3 * (i + 0.5 + 0.7 * (u01(SEED, k, s, i, 5) - 0.5)) / n, q: u01(SEED, k, s, i, 6), R: 2 + u01(SEED, k, s, i, 7), z: (u01(SEED, k, s, i, 8) - 0.5) * 6 })));
/** Where the chloroplast we go to lies in the guard cell of the first pore, um, and how it is turned. */
export const PLASTID = (() => { const g = grains(0).find(g => g.s === 1 && abs(g.u) < 0.13)!, t = 0.5; return { x: -5.3 * sin(t), y: 5.3 * cos(t), turn: t + (g.q - 0.5) * 1.2 }; })();
export function skin(p: Window, mode: 'dic' | 'glow'): Picture {
  const { field, w, h } = p, v = new View(p, field < 90 ? 1.2 : 0.75, 5, 8), n = w * h, glow = mode === 'glow', e = jigsaw(p), P = pores(field, Math.hypot(p.cx, p.cy)), near = new Float64Array(n).fill(1e9), phase = v.phase[2]!, px = v.px;
  for (const [a, b, t] of P) { const s = v.at(a, b, t, 150); if (s) v.each(s, (X, Y, i) => { near[i] = min(near[i]!, sqrt(X * X + (1.62 * Y) ** 2) - 16); }); }
  const take = glow ? null : v.three(v.take, 2), shine = glow ? v.three(v.glow, 2) : null, rough = v.phase[3]!;
  plane(p, (x, y, i) => {
    const body = near[i]! > 0, d = min(e[i]!, max(near[i]!, 0)), wall = body ? soft(max(1.4, 1.3 * px), 0.4, d) : 0;
    phase[i]! += 0.028 * (body ? 9 * sqrt(clip(d / 9, 0, 1)) : 0) + 0.13 * wall; rough[i]! += 0.072 * fbm(x / 7, y / 7, 111, 4, px / 7);
    if (take) for (let b = 0; b < 3; b++) take[3 * i + b]! += wall * 0.22 * [0.55, 0.6, 0.95][b]!;
    if (shine) for (let b = 0; b < 3; b++) shine[3 * i + b]! += wall * 0.9 * DYE[b]! * 0.55;
  });
  if (!glow) {
    const net = blur(veins(p), w, h, 9 / px), patch = blur(over(p, (x, y) => max(0, fbm(x / 34, y / 34, 113, 2))), w, h, 12 / px), low = v.three(v.take, 0);
    plane(p, (x, y, i) => { const under = tissue(x, y, px) * 0.62 * (1 - 0.8 * net[i]!) * 1.1 * (0.55 + 0.45 * patch[i]!); for (let b = 0; b < 3; b++) low[3 * i + b]! += under * GREEN[b]!; });
  }
  P.forEach(([a, b, t], k) => {
    const s = v.at(a, b, t, 20);
    if (!s) return;
    const sc = k === 0 ? 1 : 0.78 + 0.42 * u01(SEED, k, 61), gape = k === 0 ? 1 : 0.15 + 1.1 * u01(SEED, k, 62);
    v.each(s, (x, y, i) => {
      const X = x / sc, Y = y / sc, open = sqrt(clip(1 - (X / 7.5) ** 2, 0, 1));
      for (const side of [-1, 1]) {
        const bow = side * 5.3 * sqrt(clip(1 - (X / 16) ** 2, 0, 1)), d = abs(Y - bow), r = min(4 * clip(1 - (X / 16) ** 4, 0, 1) ** 0.4, abs(bow) + 0.25);
        v.add(s.k, i, 0.040, 2 * sqrt(max(r * r - d * d, 0)));
        if (abs(X) < 7.7) v.add(s.k, i, 0.10, exp(-(((Y - side * (0.4 + 1.2 * gape) * open) / 0.5) ** 2)) * 1.4);
        if (shine && abs(X) < 15.8) { const g = exp(-(((d - r) / 0.45) ** 2)); for (let c = 0; c < 3; c++) shine[3 * i + c]! += g * DYE[c]! * 0.55; }
      }
      if (take && abs(X) < 7.2) { const slit = soft(0.3, -0.3, abs(Y) - 1.25 * gape * sqrt(clip(1 - (X / 7.2) ** 2, 0, 1))); for (let c = 0; c < 3; c++) take[3 * i + c]! += slit; }
    });
    for (const g of grains(k)) {
      let gx = g.u * 11, gy = g.s * (5.3 * sqrt(1 - (gx / 16) ** 2) + (g.q - 0.5) * 2.4), { R, z } = g;
      if (k === 0 && g.s === 1 && abs(g.u) < 0.13) { gx = 0; gy = 5.3; R = 2.7; z = 0; }
      const c = cos(t), sn = sin(t), at = v.at(a + gx * c - gy * sn, b + gx * sn + gy * c, t + (g.q - 0.5) * 1.2, R * 1.3, z);
      if (!at) continue;
      if (glow) {
        const red = v.three(v.glow, at.k), seed = 700 + Math.trunc(g.q * 99);
        v.each(at, (X, Y, i) => { const tt = ball(X, Y, R * 1.1, R * 0.8) * 0.62; if (tt > 0) { const f = tt * (0.42 + 1.25 * soft(0.5, 0.12, cells(X / 0.62, Y / 0.62, seed).d1)) * 0.30; red[3 * i]! += f * 0.95; red[3 * i + 1]! += f * 0.035; red[3 * i + 2]! += f * 0.02; } });
      } else v.each(at, (X, Y, i) => v.add(at.k, i, 0.05, ball(X, Y, R * 1.1, R * 0.8) * 0.62, GREEN, 0.34));
    }
  });
  return v.picture(mode, glow ? 260 : 900, glow ? 1.05 : 0.9);
}

// ---- one chloroplast in thin section: 70 nm of stained resin under electrons
interface Stack { x: number; y: number; w: number; n: number; t: number }
/** Piles of thylakoids: middle, width, number of sheets, tilt (um). The one at the origin is where we go on. */
export const stacks = (() => {
  let kept: Stack[] | undefined;
  return (): Stack[] => {
    if (kept) return kept;
    const out: Stack[] = [{ x: 0, y: 0, w: 0.43, n: 15, t: 0.12 }];
    for (let i = 0; i < 400; i++) {
      const x = (u01(SEED, 7, i, 1) - 0.5) * 5, y = (u01(SEED, 7, i, 2) - 0.5) * 2, w = 0.28 + 0.28 * u01(SEED, 7, i, 3), n = 5 + Math.trunc(14 * u01(SEED, 7, i, 4) ** 1.6);
      if ((x / 2.35) ** 2 + (y / 0.92) ** 2 > 0.86 || Math.hypot((x + 0.95) / 0.72, (y - 0.28) / 0.34) < 1) continue;
      if (out.every(s => abs(x - s.x) > (w + s.w) * 0.5 + 0.05 || abs(y - s.y) > (n + s.n) * 0.00785 + 0.05)) out.push({ x, y, w, n, t: 0.12 + 0.22 * (u01(SEED, 7, i, 5) - 0.5) });
    }
    return kept = out;
  };
})();
/** nm: from sack to sack, a membrane, the lumen between. */
const REP = 15.7, MEM = 4, LUM = 4.5;
/** Stain across a pile by height z in nm: two membranes to each sack, with lumen between; blurred to the pixel. */
function sheets(z: number, px: number): number {
  const s = max(px * 0.5, 0.8), v = s * s + (MEM * 0.36) ** 2; let u = z / REP, f = 0; u = (u - floor(u)) * REP;
  for (const c of [REP / 2 - LUM / 2 - MEM / 2, REP / 2 + LUM / 2 + MEM / 2]) for (const k of [-1, 0, 1]) f += exp(-((u - c + k * REP) ** 2) / (2 * v)) * MEM * 0.36 / sqrt(v);
  return f;
}
export function plastid(p: Window, seed = 3): Picture {
  const { field, w, h } = p, px = field / w, piles = stacks(), bell = (x: number) => exp(-x * x);
  const threads = Array.from({ length: 9 }, (_, k) => ({ y: -0.8 + 1.6 * (k + 0.5 * u01(SEED, 8, k)) / 8, turn: 6 * u01(SEED, 9, k) }));
  const drops = Array.from({ length: 16 }, (_, i) => ({ x: (u01(SEED, 10, i, 1) - 0.5) * 4.2, y: (u01(SEED, 10, i, 2) - 0.5) * 1.4, r: 0.022 + 0.035 * u01(SEED, 10, i, 3) ** 2, flat: 1 + 0.3 * u01(SEED, 10, i, 4), dark: 0.72 + 0.15 * u01(SEED, 10, i, 5) }));
  const a = over(p, (x, y) => {
    const by = y - 0.10 * (x / 2.6) ** 2, q = sqrt((x / 2.75) ** 2 + (by / 1.16) ** 2) + 0.018 * fbm(x / 0.6, y / 0.6, 131, 3), inside = q < 1, edge = (q - 1) * 1.16;
    const wl = y - 1.62 - 0.12 * sin(x * 0.9) - 0.05 * fbm(x / 0.5, y / 0.5, 183, 3), vac = y + 1.42 + 0.10 * sin(x * 1.3 + 1) + 0.05 * fbm(x / 0.6, y / 0.6, 185, 3); let v = 0.30;
    if (!inside) {
      v = vac < 0 ? 0.055 : wl > 0 ? 0.34 + 0.05 * sin(wl * 60 + 2 * fbm(x / 0.4, y / 0.4, 187, 2)) : 0.27 + 0.10 * fbm(x / 0.25, y / 0.25, 181, 3);
      for (const c of [wl + 0.035, vac]) v += 0.45 * bell(c / max(0.0045, px * 0.6)) * min(1, 0.0075 / px);
      const mx = x - 2.62, my = y + 0.93, mq = sqrt((mx / 0.52) ** 2 + (my / 0.30) ** 2) + 0.05 * fbm(x / 0.3, y / 0.3, 189, 2), mito = mq < 1;
      if (mito) v = 0.46 + (abs(my + 0.05 * sin(mx * 20)) < 0.30 * (0.35 + 0.65 * latticeNoise(mx * 8, 0, 192) ** 2) ? 0.22 * soft(0.35, 0.75, sin(mx * 48 + 7 * fbm(x / 0.22, y / 0.22, 191, 2))) : 0);
      v += 0.40 * bell((mq - 1) * 0.3 / max(0.006, px * 0.7)) * min(1, 0.012 / px);
      if (wl < -0.05 && vac > 0.03 && !mito) { const c = cells(x / 0.045, y / 0.045, 193); if (vhash(c.I, c.J, 195) < 0.33) v += 0.33 * soft(0.40, 0.2, c.d1); }
    }
    if (vac > 0) v += 0.05 * fbm(x / 0.06, y / 0.06, 133, 5, px / 0.06) * (inside ? 1 : 0.8);
    if (inside) { const c = cells(x / 0.034, y / 0.034, 137); if (vhash(c.I, c.J, 139) < 0.24) v += 0.30 * soft(0.42, 0.25, c.d1); }
    for (const off of [0, 0.021]) v += 0.42 * bell((edge - 0.012 + off) / max(0.0045, px * 0.6)) * min(1, 0.0075 / px);
    const st = Math.hypot((x + 0.95) / 0.52, (y - 0.28) / 0.22) + 0.05 * fbm(x / 0.4, y / 0.4, 141, 2), star = soft(1.03, 0.97, st);
    v = v * (1 - star) + (0.15 + 0.03 * fbm(x / 0.3, y / 0.3, 197, 3) + 0.10 * bell((st - 1) / 0.03)) * star;
    // Single membranes that join the piles.
    if (q < 0.93) {
      const wav = by + 0.05 * fbm(x / 0.9, y / 0.9, 143, 3), s = max(0.004, px * 0.55); let lam = 0;
      threads.forEach((t, k) => { const d = wav - t.y - 0.06 * sin(x * 2.2 + t.turn), l = (bell((d - 0.005) / s) + bell((d + 0.005) / s)) * min(1, 0.0065 / px); if (l > lam && latticeNoise(x / 0.45, y / 0.3 + k * 3, 147) > -0.45) lam = l; });
      v += 0.52 * lam * (1 - star);
    }
    drops.forEach((c, i) => { const d = Math.hypot(x - c.x, (y - c.y) * c.flat); if (d < 1.4 * c.r + px) v = max(v, c.dark * soft(c.r * 1.15 + px, c.r * 0.8 - px, d + 0.1 * c.r * fbm((x - c.x) / c.r, (y - c.y) / c.r, 640 + i, 2))); });
    for (const c of piles) {
      const X0 = (x - c.x) * cos(c.t) + (y - c.y) * sin(c.t), Y0 = (y - c.y) * cos(c.t) - (x - c.x) * sin(c.t), tall = c.n * REP * 1e-3 / 2;
      if (abs(X0) > c.w + 2 * px || abs(Y0) > tall + 0.06) continue;
      const Y = Y0 - 0.025 * sin(X0 * 6 + c.x * 9) - 0.010 * fbm(X0 / 0.12, Y0 / 0.3 + c.x, 199, 2);
      if (abs(Y) >= tall) continue;
      const idx = floor(Y / (REP * 1e-3) + c.n / 2), key = Math.trunc((c.x + 9) * 1e3), half = c.w / 2 * (1 + 0.30 * (vhash(idx, key, 151) - 0.5) - 0.34 * clip(abs(idx - c.n / 2 + 0.5) / (c.n / 2), 0, 1) ** 4 + 0.05 * latticeNoise(Y / 0.03, key * 0.37, 152)), X = X0 + 0.04 * (vhash(floor(idx / 4), key, 154) - 0.5), z = Y * 1e3 + c.n / 2 * REP;
      if (px < 0.0045) {
        // Each sack closes round its own end.
        const r = Math.hypot(max(abs(X) - half, 0) * 1e3, z - (idx + 0.5) * REP), wd = Math.hypot(MEM * 0.36, px * 500), st_ = bell((r - LUM / 2 - MEM / 2) / (1.41 * wd)) * MEM * 0.36 / wd * (0.75 + 0.25 * latticeNoise(X / 0.05, idx * 2.3, 203)), cover = soft(8.6, 6.8, r);
        v = v * (1 - cover) + cover * clip(0.24 + 0.74 * st_ + (r > LUM / 2 + MEM ? 0.10 : 0), 0, 1);
      } else {
        const k = soft(half + px, half - px, abs(X)), swell = 1 + 0.10 * latticeNoise(X / 0.09, idx * 1.7, 201);
        v = v * (1 - k) + k * clip(0.30 + 0.58 * sheets(z, px * 1e3) * (0.75 + 0.25 * latticeNoise(X / 0.05, idx * 2.3, 203)) * swell + 0.22 * bell((abs(X) - half) / max(0.004, px * 0.7)), 0, 1);
      }
    }
    return v;
  });
  const t = counts(blur(a, w, h, 1.4e-3 / px).map(v => exp(-1.25 * v)), 420, seed), out = new Float64Array(3 * w * h);
  plane(p, (x, y, i) => { const g = clip((t[i]! * (1 + 0.05 * fbm((x - p.cx) / field * 3, (y - p.cy) / field * 3, 153, 2)) - 0.26) / (0.92 - 0.26), 0, 1); out[3 * i] = out[3 * i + 1] = g; out[3 * i + 2] = g * 0.985; });
  return { w, h, a: out };
}
/** The same pile, unstained, frozen in ice: a few electrons a square angstrom, seen a little out of focus. Knobs in the lumen are photosystem II. Lengths in nm. */
export function frozen(p: Window, seed = 5): Picture {
  const { field, w, h } = p, px = field / w, c1 = REP / 2 - LUM / 2 - MEM / 2, c2 = REP / 2 + LUM / 2 + MEM / 2;
  const f = over(p, (x, y) => {
    const Y = y - 7 * sin(x / 46 + 0.6) - 2.2 * fbm(x / 30, y / 60, 211, 2) - 0.10 * x, z = Y + 7.5 * REP, n = floor(z / REP), u = (z / REP - n) * REP; let f = 0;
    for (const c of [c1, c2]) { for (const lf of [-1.35, 1.35]) f += exp(-(((u - c - lf) / 0.85) ** 2)) * 0.9; f += 0.35 * exp(-(((u - c) / 2.2) ** 2)); }
    for (const side of [0, 1]) {
      const c = side ? c2 - 3.7 : c1 + 3.7, k = floor(x / 13 + 0.37 * n + side * 0.5), jx = (k + 0.5 + 0.7 * (vhash(k, n, 161 + side) - 0.5) - 0.37 * n - side * 0.5) * 13;
      if (vhash(k, n, 163 + side) < 0.62) f += 1.25 * exp(-(((x - jx) / 3.6) ** 4 + ((u - c) / 2) ** 2)) + 0.5 * exp(-(((x - jx) / 5.2) ** 4 + ((u - (side ? c2 : c1)) / 2.6) ** 2));
    }
    const endx = 46 + 16 * (vhash(n, 0, 213) - 0.5) - 0.9 * abs(n - 7), cap = x >= endx ? exp(-(((Math.hypot(max(x - endx, 0), (z / REP - n - 0.5) * REP) - (LUM / 2 + MEM / 2)) / 1.9) ** 2)) : 0, top = n >= 1 && n <= 13;
    f = top ? f * soft(1.2, -1.2, x - endx) + 1.1 * cap : 0;
    if (x > endx + 7 || !top) { const c = cells(x / 13, y / 13, 215); if (vhash(c.I, c.J, 217) < 0.5) f += 0.9 * exp(-((c.d1 * 13 / 4.6) ** 4)); }
    return f + 0.22 * fbm(x / 6, y / 6, 167, 3, px / 6);
  }), m0 = mean(f);
  const img = filtered(f.map(v => v - m0), w, h, (fy, fx) => { const k2 = (fx * fx + fy * fy) / (px * px); return sin(PI * 0.00197 * 1800 * k2 + 0.07) * exp(-k2 * 1.6); }), s0 = std(img);
  const seen = blur(counts(img.map(v => 1 - 0.30 * v / s0 * 0.5), 60 * px * px * 9, seed), w, h, 0.32 / px), m = mean(seen), s = std(seen, m), a = new Float64Array(3 * w * h);
  seen.forEach((v, i) => { a[3 * i] = a[3 * i + 1] = a[3 * i + 2] = clip(0.5 + (v - m) / s * 0.17, 0, 1); });
  return { w, h, a };
}
/** The face of one sack, felt by a probe in water: photosystem II, in pairs, stands 4 nm proud among the smaller antennas. Lengths in nm. */
export function membrane(p: Window): Picture {
  const { w, h } = p, z = over(p, (x, y) => {
    let z = 0.25 * fbm(x / 3, y / 3, 171, 3), c = cells(x / 19 + 0.3 * fbm(x / 60, y / 60, 221, 2), y / 19, 173, 0.95);
    const a = 3.14159 * vhash(c.I, c.J, 175), full = 0.55 + 0.5 * vhash(c.I, c.J, 223), X = (c.vx * cos(a) + c.vy * sin(a)) * 21, Y = (c.vy * cos(a) - c.vx * sin(a)) * 21, hill = (x0: number, y0: number, r: number, t: number) => t * exp(-((((X - x0) ** 2 + (Y - y0) ** 2) / r ** 2) ** 1.3));
    const q = max(hill(4.1, 1.2, 3.1, 3.9), hill(-4.1, -1.2, 3.1, 3.9), hill(2.2, -2.6, 2.4, 2.9), hill(-2.2, 2.6, 2.4, 2.9));
    z = max(z, q * full + (q > 1 ? 0.5 * fbm(x / 2.2, y / 2.2, 225, 2) : 0));
    c = cells(x / 8.2, y / 8.2, 177, 0.6);
    const R = Math.hypot(c.vx, c.vy) * 8.2, th = Math.atan2(c.vy, c.vx) - 2.0944 * vhash(c.I, c.J, 179);
    return max(z, (0.35 + 0.5 * vhash(c.I, c.J, 227)) * exp(-(((R - 1.7) / 1.7) ** 2)) * (0.75 + 0.25 * cos(3 * th)));
  });
  return { w, h, a: warm(scale01(trace(blur(z, w, h, 0.55 / (p.field / w)), w, h, 0.05, 9, 0.4))) };
}

/** Width of the old picture of the whole molecule, angstrom, and the middle of that picture from the magnesium. */
export const MOLECULE = (() => {
  let kept: { field: number; x: number; y: number } | undefined;
  return () => {
    if (kept) return kept;
    const { P } = chlorophyll(), lo = [0, 1].map(i => min(...P.map(p => p[i]!))), hi = [0, 1].map(i => max(...P.map(p => p[i]!))), field = 1.42 * max(hi[0]! - lo[0]!, (hi[1]! - lo[1]!) * 1.25);
    return kept = { field, x: (lo[0]! + hi[0]!) / 2, y: (lo[1]! + hi[1]!) / 2 - 0.03 * field };
  };
})();
/** One chlorophyll, by the density of its electrons, angstrom from the magnesium: the old picture of the whole and that of the metal with its four nitrogens, and between the two what lies between their numbers. */
export function molecule(p: Window): Picture {
  const m = chlorophyll(), M = MOLECULE(), u = clip(Math.log(p.field / 6.6) / Math.log(M.field / 6.6), 0, 1), { w, h } = p;
  // Seen from 60 angstrom over the middle of the old picture, then from ever farther: that middle stands still, so the atoms are laid out from it.
  const all: Atoms = { E: m.E, P: m.P.map(q => [q[0] - M.x, q[1] - M.y, q[2]]) }, d = project(all, p.field, w, h, u > 0 ? 60 / u : 0, 0, p.cx - M.x, p.cy - M.y), k = 0.8 * (0.35 / 0.8) ** u, t = d.map(v => Math.log1p(v / k));
  return { w, h, a: ink(t, percentiles(t, [99.9 - 0.1 * u])[0]) };
}
/** The magnesium alone among its neighbours, down to its nucleus: clip.py's way from the last bond to the nucleus, for this atom. Angstrom across. */
export function metal(p: Window): Picture {
  const { field: A, w, h } = p, m = chlorophyll();
  if (A < 0.4) return deep(m, 'Mg', A, w, h, p.cx, p.cy);
  const s = molecule(p), k = clip((3 - A) / 2.6, 0, 1);
  if (k > 0) { const d = deepInk(project(m, A, w, h, 0, 0, p.cx, p.cy)); s.a.forEach((v, i) => { s.a[i] = v * (1 - k) + k * d[i]!; }); }
  return s;
}
