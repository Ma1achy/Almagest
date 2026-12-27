/**
 * Sea water, molecule by molecule (water.cpp of cloud/inner-zoom, line by line): a box of 216 places reached by a fixed number of seeded Monte Carlo moves from a loose lattice, with the
 * charges of SPC/E; it repeats at its edges. The way ends at one sodium, one of the waters it holds, one hydrogen of that water, and its proton. Angstrom.
 */
import { deep, ink, project, type Atoms, type Element } from '../cell/dense';
import { hash } from '../noise';
import { clip, percentiles } from '../numpy';
import type { Picture, Window } from '../view/scope';
import { Rng, add, ball, basis, cross, dot, len, scale, unit, type V } from '../view/z';

const { sqrt, exp, cos, sin, floor, round, PI, max, min } = Math;
/**
 * The order in which a turn's and a step's chances are drawn is that of the compiler the old pictures came from: theirs is this very instant of the water.
 * 1 less the error function, for x under 3: its series, to the last figures.
 */
function erfc(x: number): number { let t = x, s = x; for (let n = 1; n < 80 && t > 1e-18 * s; n++) { t *= 2 * x * x / (2 * n + 1); s += t; } return 1 - 2 / sqrt(PI) * exp(-x * x) * s; }
interface Molecule { p: [V, V, V]; /** 0 water, 1 sodium, 2 chloride. */ k: number }
const OXYGEN = -0.8476, HYDROGEN = 0.4238, DEEP = [0.1553, 0.1, 0.1] as const, WIDE = [3.166, 2.35, 4.40] as const;
export interface Brine extends Atoms { /** Width of the box. */ box: number }
export function brine(side = 6, ions = 2, sweeps = 1200, seed = 1): Brine {
  const N = side ** 3, L = Math.cbrt(N * 18.015 / 0.6022), kT = 0.5961, C = 332.0637, rc = L / 2 * 0.999, r = new Rng(hash(seed, 3) | 0), T = new Float64Array(4097), w: Molecule[] = [];
  const put = (o: V): [V, V, V] => { const v = r.next(), a = ball(r.next(), v), [t, b] = basis(a), f = 2 * PI * r.next(), s = add(scale(t, cos(f)), b, sin(f)), h = 109.47 / 2 * PI / 180; return [o, add(add(o, a, cos(h)), s, sin(h)), add(add(o, a, cos(h)), s, -sin(h))]; };
  for (let i = 0; i < N; i++) w.push({ k: 0, p: put(scale([i % side + 0.5, floor(i / side) % side + 0.5, floor(i / side / side) + 0.5], L / side)) });
  for (let i = 0; i < 2 * ions; i++) w[hash(9, i) % N]!.k = 1 + i % 2;
  // Damped, shifted charges in the place of a full sum over all the boxes.
  for (let i = 1; i <= 4096; i++) { const q = rc * i / 4096; T[i] = C * (erfc(0.22 * q) / q - erfc(0.22 * rc) / rc); } T[0] = T[1]!;
  const charge = (k: number, i: number) => k === 1 ? 1 : k === 2 ? -1 : i ? HYDROGEN : OXYGEN;
  const pair = (ak: number, a: readonly V[], b: Molecule): number => {
    const a0 = a[0]!, b0 = b.p[0], sx = L * round((b0[0] - a0[0]) / L), sy = L * round((b0[1] - a0[1]) / L), sz = L * round((b0[2] - a0[2]) / L), dx = b0[0] - a0[0] - sx, dy = b0[1] - a0[1] - sy, dz = b0[2] - a0[2] - sz, R2 = dx * dx + dy * dy + dz * dz;
    if (R2 > rc * rc) return 0;
    const g = 0.5 * (WIDE[ak]! + WIDE[b.k]!), e = sqrt(DEEP[ak]! * DEEP[b.k]!); let x = g * g / R2; if (x > 6) return 1e6; x = x * x * x; let E = 4 * e * (x * x - x); const na = ak ? 1 : 3, nb = b.k ? 1 : 3;
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
      const p = a[i]!, q = b.p[j]!, X = q[0] - p[0] - sx, Y = q[1] - p[1] - sy, Z = q[2] - p[2] - sz, rr = sqrt(X * X + Y * Y + Z * Z);
      if (rr < 0.4) return 1e6; if (rr >= rc) continue; const u = rr / rc * 4096, k = min(4095, Math.trunc(u)), t = T[k]!; E += charge(ak, i) * charge(b.k, j) * (t + (T[k + 1]! - t) * (u - k));
    }
    return E;
  }, energy = (i: number, k: number, p: readonly V[]) => { let e = 0; for (let j = 0; j < N; j++) if (j !== i) e += pair(k, p, w[j]!); return e; };
  for (let s = 0; s < sweeps; s++) {
    const st = s < sweeps / 5 ? 0.35 : 0.22;
    for (let n = 0; n < N; n++) {
      const i = Math.trunc(r.next() * N), m = w[i]!, sz = (r.next() - 0.5) * 2 * st, sy = (r.next() - 0.5) * 2 * st, sx = (r.next() - 0.5) * 2 * st, v = r.next(), ax = ball(r.next(), v), a = (r.next() - 0.5) * 2 * 0.45, ca = cos(a), sa = sin(a), o = m.p[0];
      const p = m.p.map((q): V => { const e = add(q, o, -1); return add(add(add(add(o, [sx, sy, sz]), e, ca), cross(ax, e), sa), ax, dot(ax, e) * (1 - ca)); }) as [V, V, V], dE = energy(i, m.k, p) - energy(i, m.k, m.p);
      if (dE < 0 || r.next() < exp(-dE / kT)) m.p = p;
    }
  }
  const E: Element[] = [], P: V[] = [];
  for (const m of w) { const s = m.p[0].map(x => L * floor(x / L)) as V; for (let k = 0; k < (m.k ? 1 : 3); k++) { E.push(m.k === 1 ? 'Na' : m.k === 2 ? 'Cl' : k ? 'H' : 'O'); P.push(add(m.p[k]!, s, -1)); } }
  return { box: L, E, P };
}

interface Cut { /** Sodium among water, its nearest waters in the plane of the picture. */ slab: Atoms; /** That water by itself, laid flat, from the same hydrogen. */ water: Atoms; /** The old pictures' middles, from where that hydrogen is seen in each: the sodium; and the oxygen, a quarter of an angstrom under it. */ salt: V; mid: V }
/** The eye of the first picture stands so high over the sodium. */
const HIGH = 30;
let kept: Cut | undefined;
export function cut(): Cut {
  if (kept) return kept;
  const { box: B, E, P: all } = brine(), na = all[E.indexOf('Na')]!, wrap = (x: number) => ((x + B / 2) % B + B) % B - B / 2, P = all.map((p): V => [wrap(p[0] - na[0]), wrap(p[1] - na[1]), wrap(p[2] - na[2])]);
  const O = P.flatMap((p, i) => E[i] === 'O' ? [{ p, i }] : []).sort((a, b) => dot(a.p, a.p) - dot(b.p, b.p)).slice(0, 6), first = O[0]!, x = unit(first.p), flat = O.slice(1).reduce((a, b) => Math.abs(dot(b.p, x)) / len(b.p) < Math.abs(dot(a.p, x)) / len(a.p) ? b : a).p, y = unit(add(flat, x, -dot(flat, x))), z = cross(x, y);
  // The three atoms of that water as they lie in the box; an atom over the box's edge comes from its neighbour.
  const own = [0, 1, 2].map(k => { const d = add(P[first.i + k]!, first.p, -1); return d.map(v => v - B * round(v / B)) as V; }), e1 = unit(add(own[1]!, own[2]!)), d = add(own[1]!, own[2]!, -1), e2 = unit(add(d, e1, -dot(d, e1))), down = scale(e1, -1), e3 = cross(e2, down), lie = own.map((p): V => [dot(e2, p), dot(down, p), dot(e3, p)]), H = lie[1]!;
  const seen = (p: V): V => [dot(x, p), dot(y, p), dot(z, p)], at = seen(add(first.p, own[1]!)), slab: Atoms = { E: [], P: [] };
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) P.forEach((p, n) => { const q = seen([p[0] + i * B, p[1] + j * B, p[2] + k * B]); if (Math.abs(q[2]) < 1.5) { slab.E.push(E[n]!); slab.P.push(q); } });
  return kept = { slab, water: { E: ['O', 'H', 'H'], P: lie.map(p => add(p, H, -1)) }, salt: scale([-at[0], -at[1], 0], HIGH / (HIGH - at[2])), mid: [-H[0], -H[1] - 0.25, -H[2]] };
}
/** Sea water, a cut 0.3 nm thick, one instant: sodium among water. */
export function salt(p: Window): Picture {
  const { slab, salt: mid } = cut(), { field: A, w, h } = p, a = project(slab, A, w, h, HIGH, 0.15, p.cx - mid[0], p.cy - mid[1]).map(x => Math.log1p(x / 0.5)); return { w, h, a: ink(a, percentiles(a, [99.8])[0]!) };
}
/** One of those waters, two hydrogens sunk in the oxygen; then one hydrogen, a small peak on the slope of the oxygen; and in that peak one proton. */
export function water(p: Window): Picture {
  const { water: m } = cut(), { field: A, w, h, cx, cy } = p; if (A < 0.4) return deep(m, 'H', A, w, h, cx, cy);
  const a = project(m, A, w, h, 0, 0, cx, cy), t = a.map(x => Math.log1p(x / 0.12)), s = ink(t, percentiles(t, [99.9])[0]!), k = clip((3 - A) / (3 - 0.62), 0, 1); if (!k) return { w, h, a: s };
  const low = a.reduce((x, y) => min(x, y)), d = ink(a.map(x => Math.log(max(x, 1e-300) / max(low, 1e-300)))); return { w, h, a: s.map((x, i) => x * (1 - k) + k * d[i]!) };
}
