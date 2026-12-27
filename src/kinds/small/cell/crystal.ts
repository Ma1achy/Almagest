/**
 * The skin of a quartz grain from its sheets of atoms to one nucleus (quartz.py, matter.py and the film's probe and drawn stages in clip.py of cloud/inner-zoom, line by line). The crystal is the
 * grain's own (sand.ts): what its smooth skin leaves of the lattice is there. Angstrom on the picture's axes, z along the line of sight, from the skin's height at the address.
 */
import { deep, deepInk, ink, project, scale01, trace, warm, type Atoms, type Element } from './dense';
import { blur, clip, percentiles } from '../numpy';
import { crystal, grain, heights, lay, sight, type Bed, type Sand } from '../sand';
import type { Picture, Window } from '../view/scope';
import { add, dot, scale, unit, type V } from '../view/z';

/** Angstrom between sheets of the rhomb face. */
const RHOMB = 3.3434, STEP = 2 ** 0.5;
const cellOf = (a: number, c: number): [V, V, V] => [[a, 0, 0], [-a / 2, a * Math.sqrt(3) / 2, 0], [0, 0, c]];
/** Left alpha quartz, P3_2 21, a 4.9137, c 5.4047; Si x .4697, O .4135 .2669 .1191. */
export const QUARTZ = ((): { cell: [V, V, V]; base: { e: Element; at: V }[] } => {
  const turns: ((p: V) => V)[] = [p => p, ([x, y, z]) => [-y, x - y, z + 2 / 3], ([x, y, z]) => [-x + y, -x, z + 1 / 3]], ops = [...turns, ...turns.map(f => ([x, y, z]: V) => f([x - y, -y, -z]))], base: { e: Element; at: V }[] = [], near = (a: number, b: number) => Math.abs(((a - b + 0.5) % 1 + 1) % 1 - 0.5) < 1e-6;
  for (const [e, p] of [['Si', [0.4697, 0, 0]], ['O', [0.4135, 0.2669, 0.1191]]] as [Element, V][]) for (const f of ops) { const q = f(p).map(x => ((Number(x.toFixed(9)) % 1) + 1) % 1) as V; if (!base.some(b => b.e === e && b.at.every((x, i) => near(q[i]!, x)))) base.push({ e, at: q }); }
  return { cell: cellOf(4.9137, 5.4047), base };
})();
/** The lattice in the picture: the way from its axes to the crystal's, and where the address lies in the crystal. */
export interface Lie { R: [V, V, V]; o: V; sand: Sand }
function lieOf(s: Sand): Lie {
  const g = grain(s, s.target), X = crystal(g), w = sight(s, 1), on = (v: V): V => [dot(X[0], v), dot(X[1], v), dot(X[2], v)];
  return { R: [on(w.right), on(w.up), on(s.axis)], o: scale(on(g.c), -1e4), sand: s };
}
/** The smooth skin meets the sheets of the crystal: a sheet is there where its middle lies under the skin. nm. */
export function sheets(h: Float64Array, l: Lie): Float64Array { const ph = dot(l.R[2], l.o) / RHOMB, d = RHOMB / 10; return h.map(z => (Math.floor(z / d + ph) - ph) * d); }
type Skin = (x: number, y: number) => number;
/** Silicon and oxygen that lie under the skin near the summit. An oxygen stays if a silicon holds it; one held once carries hydrogen. */
export function atoms(l: Lie, field: number, deepA: number, skin: Skin, pad: number, z0: number): Atoms {
  const o = add(l.o, l.R[2], z0), r = field / 2 + pad, { cell, base } = QUARTZ, lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9], a = cell[0][0], c = cell[2][2], h = cell[1][1], back = (p: V): V => add(add(scale(l.R[0], p[0]), l.R[1], p[1]), l.R[2], p[2]);
  // Shares of the cell of a place: the cell's rows stand on their sides.
  const share = (p: V): V => { const y = p[1] / h; return [(p[0] + y * a / 2) / a, y, p[2] / c]; };
  for (const x of [-r, r]) for (const y of [-r, r]) for (const z of [-deepA - 2, 6]) { const q = share(add(back([x, y, z]), o)); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, q[i]!); hi[i] = Math.max(hi[i]!, q[i]!); } }
  const Si: V[] = [], O: V[] = [];
  // A slab is thin and lies aslant in the crystal: along the row that crosses it most steeply only the few cells inside it are asked for.
  const rise = cell.map(v => dot(l.R[2], v)), C = [0, 1, 2].reduce((m, i) => (Math.abs(rise[i]!) > Math.abs(rise[m]!) ? i : m)), A = (C + 1) % 3, B = (C + 2) % 3, z00 = -dot(l.R[2], o), from = (i: number) => Math.floor(lo[i]!) - 1, to = (i: number) => Math.ceil(hi[i]!);
  for (const { e, at } of base) for (let i = from(A); i <= to(A); i++) for (let j = from(B); j <= to(B); j++) {
    const z1 = z00 + (i + at[A]!) * rise[A]! + (j + at[B]!) * rise[B]! + at[C]! * rise[C]!, k0 = (-deepA - 2 - z1) / rise[C]!, k1 = (5 - z1) / rise[C]!;
    for (let k = Math.max(from(C), Math.floor(Math.min(k0, k1))); k <= Math.min(to(C), Math.ceil(Math.max(k0, k1))); k++) {
      const n: V = [0, 0, 0]; n[A] = i + at[A]!; n[B] = j + at[B]!; n[C] = k + at[C]!;
      const q: V = [n[0] * a - n[1] * a / 2 - o[0], n[1] * h - o[1], n[2] * c - o[2]], z = dot(l.R[2], q); if (z <= -deepA - 2 || z >= 5) continue;
      const x = dot(l.R[0], q), y = dot(l.R[1], q); if (Math.abs(x) >= r || Math.abs(y) >= r) continue;
      if (e === 'O') O.push([x, y, z]); else if (z < skin(x, y)) Si.push([x, y, z]);
    }
  }
  const grid = new Map<number, number[]>(), name = (p: V, a = 0, b = 0, c = 0) => ((Math.floor(p[0] / 2) + a + 512) * 1024 + Math.floor(p[1] / 2) + b + 512) * 1024 + Math.floor(p[2] / 2) + c + 512; Si.forEach((p, i) => { const k = name(p), had = grid.get(k); if (had) had.push(i); else grid.set(k, [i]); });
  const keep: V[] = [], H: V[] = [];
  for (const p of O) {
    const near: number[] = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const i of grid.get(name(p, a, b, c)) ?? []) { const d = add(Si[i]!, p, -1); if (dot(d, d) < 3.4) near.push(i); }
    if (!near.length) continue; keep.push(p); if (near.length === 1 && p[2] > -4) H.push(add(p, unit(add(unit(add(p, Si[near[0]!]!, -1)), [0.55, 0.2, 0.5])), 0.96));
  }
  return { E: [...Si.map(() => 'Si' as const), ...keep.map(() => 'O' as const), ...H.map(() => 'H' as const)], P: [...Si, ...keep, ...H] };
}
const REACH: Partial<Record<Element, number>> = { Si: 1.6, O: 1.75, H: 1.25, C: 1.7 };
/** Height of the surface where the force on the tip is constant. The force falls off as an exponential, so the heights of atoms add in that way: smooth hills, no balls. */
export function probed({ E, P }: Atoms, field: number, W: number, H: number, cx0 = 0, cy0 = 0): Float64Array {
  const near = 1.9, r = 8.5, tip = 2.4, out = new Float64Array(W * H), px = field / W, top = P.reduce((m, p) => Math.max(m, p[2]), -Infinity);
  P.forEach((p, n) => {
    if (p[2] < top - 11) return;
    const cx = W / 2 + (p[0] - cx0) / px, cy = H / 2 - (p[1] - cy0) / px, x0 = Math.max(0, Math.trunc(cx - r / px)), x1 = Math.min(W, Math.trunc(cx + r / px) + 2), y0 = Math.max(0, Math.trunc(cy - r / px)), y1 = Math.min(H, Math.trunc(cy + r / px) + 2), R = REACH[E[n]!]!, k = near * (p[2] - top + R - 1.75), q = near / (2 * (R + tip));
    for (let j = y0; j < y1; j++) { const Y = (j + 0.5 - cy) * px; for (let i = x0; i < x1; i++) { const X = (i + 0.5 - cx) * px; out[j * W + i]! += Math.exp(k - (X * X + Y * Y) * q); } }
  });
  return out.map(v => top + Math.log(v + 1e-12) / near);
}

interface Spot { lie: Lie; z0: number; skin: Skin; /** The same between places 6 angstrom apart, for pictures of many atoms. */ even: Skin; /** The silicon atom the way ends at. */ a: V }
const spots = new Map<string, Spot>();
/** The skin near the summit, and the atom we go to: the silicon nearest the line of sight under the first sheet. */
export function spot(bed: Bed): Spot {
  const key = JSON.stringify(bed), had = spots.get(key); if (had) return had;
  // The old program took the skin from a picture of 480 by 480 places, 60 nm wide; only those asked for are worked out.
  const s = lay(bed, 0.06), lie = lieOf(s), seen = new Map<number, number>(), at = (i: number, j: number) => { const k = j * 480 + i; let z = seen.get(k); if (z === undefined) seen.set(k, z = Math.fround(heights(s, 480, 480, 0, 0, [[i, j]])[0]!) * 10); return z; }, z0 = at(240, 240);
  const skin: Skin = (x, y) => at(clip(Math.trunc((x / 600 + 0.5) * 480), 0, 479), clip(Math.trunc((0.5 - y / 600) * 480), 0, 479)) - z0;
  const all = atoms(lie, 12, 9, skin, 3, z0); let S = all.P.filter((_, i) => all.E[i] === 'Si'); const top = S.reduce((m, p) => Math.max(m, p[2]), -Infinity); S = S.filter(p => p[2] < top - 0.5);
  const far = (p: V) => Math.hypot(p[0], p[1]) + 0.05 * Math.abs(p[2]), a = S.reduce((m, p) => (far(p) < far(m) ? p : m)), n = 97, coarse = new Float64Array(n * n).fill(NaN), node = (i: number, j: number) => { const k = j * n + i, had = coarse[k]!; return had === had ? had : coarse[k] = skin((i / 96 - 0.5) * 598, (0.5 - j / 96) * 598); };
  const even: Skin = (x, y) => { const u = clip((x / 598 + 0.5) * 96, 0, 95.999), v = clip((0.5 - y / 598) * 96, 0, 95.999), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j; return (node(i, j) * (1 - p) + node(i + 1, j) * p) * (1 - q) + (node(i, j + 1) * (1 - p) + node(i + 1, j + 1) * p) * q; };
  const out = { lie, z0, skin, even, a }; spots.set(key, out); return out;
}
/** Which picture of the old film is this wide: its number is the seed of the scanner's own noise. */
const keyOf = (m: number) => Math.max(0, Math.round(Math.log(0.12 / m) / Math.log(STEP)));
/** What the tip of a probe feels: height in false colour, ledges first, then the atoms. nm. */
export function felt(p: Window, bed: Bed): Picture {
  const { field: nm, w, h } = p, near = clip((Math.log10(60) - Math.log10(nm)) / 0.5, 0, 1), k = keyOf(nm * 1e-9), out = new Float64Array(w * h);
  if (near < 1) { const s = lay(bed, nm * 1e-3), z = blur(sheets(blur(heights(s, w, h, p.cx * 1e-3, p.cy * 1e-3), w, h, 1), lieOf(s)), w, h, Math.max(0.6, 0.8 / (nm / w))); scale01(trace(z, w, h, 0.015, k, 0.3)).forEach((v, i) => { out[i]! += v * (1 - near); }); }
  if (near > 0) { const c = spot(bed), A = nm * 10, off = Math.hypot(p.cx, p.cy) * 20, z = probed(atoms(c.lie, A + off, 7.5, A > 250 ? c.even : c.skin, 6, c.z0), A, w, h, c.a[0] + p.cx * 10, c.a[1] + p.cy * 10); scale01(trace(z, w, h, 0.035, k, 0.12)).forEach((v, i) => { out[i]! += v * near; }); }
  return { w, h, a: warm(out) };
}
/** Charge along the line of sight: electrons by a logarithm whose span follows the picture, and the nucleus in the middle by its own measure. Angstrom. */
export function charge(p: Window, bed: Bed): Picture {
  const { field: A, w, h, cx, cy } = p, c = spot(bed), off = 2 * Math.hypot(cx, cy), all = atoms(c.lie, Math.min(Math.max(A, 1.5) + off, 80), 8, c.skin, 4, c.z0), eye = A > 4 ? 30 : 0, P = all.P.map((q): V => [q[0] - c.a[0], q[1] - c.a[1], eye ? q[2] : q[2] - c.a[2]]), here = { E: all.E, P };
  if (A <= 0.4) return deep(here, 'Si', A, w, h, cx, cy);
  const a = project(here, A, w, h, eye, 0.42 * Math.min(1, A / 7), cx, cy), t = a.map(x => Math.log1p(x / 1.2)), s = ink(t, percentiles(t, [99.75])[0]!);
  if (A > 3) return { w, h, a: s };
  const u = clip((3 - A) / 2.6, 0, 1), d = deepInk(a); return { w, h, a: s.map((x, i) => x * (1 - u) + u * d[i]!) };
}

