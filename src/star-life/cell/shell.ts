/**
 * Shells of Astrophage grown from a record, line by line from the first pass (shell.py). Unit length: the cell's radius, 5 um when full grown; +x is the drive's face.
 *
 * Why it looks so: rolled carbon closes a ball with twelve five-sided corners, so it is slightly faceted (known of carbon onions); carbon grows by winding steps round one flaw, so
 * the newest leaf ends in a spiral stair (known of graphite); a shell laid down warm and cooled wrinkles in straight creases that meet (known of thin graphite). The dish that sends
 * the drive's line is our own. tests/unit/star-life-cell.test.ts holds the shells to the old program.
 */
import { Generator } from '../../small/numpy';
import { starNoise } from '../../photometric/body/star-noise';
import kept from './shells.json';

export type V3 = [number, number, number];
const KEYS = ['facet', 'swell', 'turns', 'arms', 'ragged', 'step', 'creases', 'crease', 'face', 'ribs', 'worn'] as const;
type Key = typeof KEYS[number];
export type ShellRecord = Record<Key | 'seed', number>;
export type ShellId = keyof typeof kept.shells;
const RANGES = kept.ranges as unknown as Record<Key, [number, number]>, PARTS = kept.parts as unknown as Record<string, Key[]>;
export const record = (id: ShellId): ShellRecord => ({ ...kept.base, ...kept.shells[id] });
/** Another cell of the same kind of life: every number slides inside its range. */
export function relative(r: ShellRecord, seed: number, step = .35): ShellRecord {
  const g = new Generator([seed, 9]), o = { ...r, seed };
  for (const k of KEYS) { const [lo, hi] = RANGES[k]; o[k] = Math.min(hi, Math.max(lo, r[k] + step * g.gauss() * .4 * (hi - lo))); }
  return o;
}
export const blend = (a: ShellRecord, b: ShellRecord, t = .5): ShellRecord => { const o = { ...a }; for (const k of KEYS) o[k] = (1 - t) * a[k] + t * b[k]; return o; };
export const lend = (a: ShellRecord, b: ShellRecord, ...parts: string[]): ShellRecord => { const o = { ...a }; for (const p of parts) for (const k of PARTS[p]!) o[k] = b[k]; return o; };

const { sqrt, sin, cos, exp, abs, max, min, floor, acos, atan2, tanh, PI } = Math;
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: ArrayLike<number>): V3 => { const l = max(sqrt(dot(a, a)), 1e-12); return [a[0]! / l, a[1]! / l, a[2]! / l]; };
export const smooth = (a: number, b: number, x: number): number => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angle = (c: number) => acos(min(1, max(-1, c)));
/** Octaves of the stars' noise, at spread 1 (base.h). */
export function fbm(x: number, y: number, z: number, k: number, seed: number, octaves = 3, gain = .55): number {
  let a = 1, t = 0, n = 0; x *= k; y *= k; z *= k;
  for (let o = 0; o < octaves; o++) { t += a * starNoise(x, y, z, seed + 101 * o); n += a * a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; z = z * 2.03 + 9.7; a *= gain; }
  return t / sqrt(n);
}
/** Any turn, from a seed: NumPy's QR of a matrix of bell numbers. */
export function turnOf(seed: number): [V3, V3, V3] {
  const g = new Generator([seed, 3]), a = [0, 1, 2].map(() => [g.gauss(), g.gauss(), g.gauss()]), q = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 0; k < 2; k++) {
    const below = sqrt([k + 1, k + 2].reduce((s, i) => s + (a[i]?.[k] ?? 0) ** 2, 0)), top = a[k]![k]!, beta = -Math.sign(top) * Math.hypot(top, below), tau = (beta - top) / beta, v = [0, 1, 2].map(i => i < k ? 0 : i === k ? 1 : a[i]![k]! / (top - beta));
    for (let j = 0; j < 3; j++) { const s = tau * v.reduce((t, x, i) => t + x * a[i]![j]!, 0); for (let i = 0; i < 3; i++) a[i]![j]! -= s * v[i]!; }
    for (let i = 0; i < 3; i++) { const s = tau * v.reduce((t, x, j) => t + x * q[i]![j]!, 0); for (let j = 0; j < 3; j++) q[i]![j]! -= s * v[j]!; }
  }
  return q as [V3, V3, V3];
}

/** A ball of even triangles: 20 x 4^level. */
export interface Ball { v: Float64Array; t: Uint32Array }
const balls: Ball[] = [];
export function ico(level: number): Ball {
  if (balls[level]) return balls[level]!;
  if (!level) {
    const g = (1 + sqrt(5)) / 2, v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
    return balls[0] = { v: Float64Array.from(v.flatMap(p => unit(p))), t: Uint32Array.from([0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]) };
  }
  const { v, t } = ico(level - 1), n = v.length / 3, m = t.length / 3, keys = new Float64Array(3 * m), edge = (a: number, b: number) => min(a, b) * n + max(a, b);
  for (let i = 0; i < m; i++) { const a = t[3 * i]!, b = t[3 * i + 1]!, c = t[3 * i + 2]!; keys[i] = edge(a, b); keys[m + i] = edge(b, c); keys[2 * m + i] = edge(c, a); }
  // The middle of each edge once, in the order of the edges.
  const sorted = keys.slice().sort(); let u = 0; for (let i = 0; i < sorted.length; i++) if (!i || sorted[i] !== sorted[i - 1]) sorted[u++] = sorted[i]!;
  const out = new Float64Array(3 * (n + u)); out.set(v);
  for (let i = 0; i < u; i++) { const a = floor(sorted[i]! / n), b = sorted[i]! % n; out.set(unit([v[3 * a]! + v[3 * b]!, v[3 * a + 1]! + v[3 * b + 1]!, v[3 * a + 2]! + v[3 * b + 2]!]), 3 * (n + i)); }
  const find = (k: number) => { let a = 0, b = u - 1; while (a < b) { const q = (a + b) >> 1; if (sorted[q]! < k) a = q + 1; else b = q; } return n + a; }, tri = new Uint32Array(12 * m);
  for (let i = 0; i < m; i++) { const A = t[3 * i]!, B = t[3 * i + 1]!, C = t[3 * i + 2]!, a = find(keys[i]!), b = find(keys[m + i]!), c = find(keys[2 * m + i]!); tri.set([A, a, c], 3 * i); tri.set([B, b, a], 3 * (m + i)); tri.set([C, c, b], 3 * (2 * m + i)); tri.set([a, b, c], 3 * (3 * m + i)); }
  return balls[level] = { v: out, t: tri };
}
const FACES = (() => { const { v, t } = ico(0); return Array.from({ length: 20 }, (_, i) => unit([0, 1, 2].map(k => v[3 * t[3 * i]! + k]! + v[3 * t[3 * i + 1]! + k]! + v[3 * t[3 * i + 2]! + k]!))); })();

/** `r`: radius; `wear`; `hollow`: share of the drive's face; `u`: the way over the newest leaf. */
export interface Relief { r: number; wear: number; hollow: number }
/** The outer face of a whole shell, for a direction. */
export function relief(r: ShellRecord): (x: number, y: number, z: number) => Relief {
  const s = Math.trunc(r.seed), Q = turnOf(s), g = new Generator([s, 7]), m = Math.trunc(r.creases), pts = Array.from({ length: max(m, 4) }, () => unit([g.gauss(), g.gauss(), g.gauss()])), arms = floor(r.arms), ribbed = Math.round(r.ribs), dish = r.face * .8;
  return (x, y, z) => {
    let d0 = -9, d1 = -9; const q: V3 = [x * Q[0][0] + y * Q[1][0] + z * Q[2][0], x * Q[0][1] + y * Q[1][1] + z * Q[2][1], x * Q[0][2] + y * Q[1][2] + z * Q[2][2]];
    for (const f of FACES) { const d = dot(q, f); if (d > d0) { d1 = d0; d0 = d; } else if (d > d1) d1 = d; }
    const h0 = .7947 / d0, h1 = .7947 / d1, soft = .035, k = min(1, max(0, .5 + .5 * (h1 - h0) / soft)), poly = (h1 + (h0 - h1) * k - soft * k * (1 - k)) / .86, body = 1 + r.facet * (poly - 1) + r.swell * .05 * fbm(x, y, z, 1.5, s + 1, 3);
    // The stair: height climbs slowly round the far pole and drops at the edge of each leaf.
    const rim = angle(x), th = PI - rim, az = atan2(z, y), turn = r.turns * th / PI + arms * az / (2 * PI) + r.ragged * (.30 * fbm(x, y, z, 1.5, s + 4, 2) + .05 * fbm(x, y, z, 4.5, s + 5, 3, .5)), u = turn - floor(turn), fade = smooth(.15, .5, th) * smooth(.62, .82, rim);
    const stair = r.step * .01 * (smooth(0, .035, u) - .55 * smooth(.06, 1, u) + .55 * exp(-u / .06) * smooth(0, .03, u));
    // Creases: thin raised lines between far-spaced centres, broken here and there.
    let crease = 0;
    if (m) {
      const n = unit([x + .10 * fbm(x, y, z, 2, s + 11, 2), y + .10 * fbm(x, y, z, 2, s + 12, 2), z + .10 * fbm(x, y, z, 2, s + 13, 2)]); let a = -9, b = -9;
      for (const p of pts) { const d = dot(n, p); if (d > a) { b = a; a = d; } else if (d > b) b = d; }
      const A = angle(a), e = (angle(b) - A) * .5; crease = e < .08 ? r.crease * .012 * exp(-((e / .012) ** 2)) * smooth(-.5, .5, fbm(x, y, z, 2.1, s + 15, 2)) * smooth(.02, .08, A) : 0;
    }
    const e = rim / dish, hollow = smooth(1.02, .93, e), lip = exp(-(((e - 1.04) / .05) ** 2)), ribs = sin(az * ribbed) * smooth(.25, .6, e) * smooth(.97, .85, e), rings = cos(e * 24) * smooth(.05, .2, e) * smooth(.97, .85, e);
    const R = body + (stair * fade + crease * fade) * (1 - hollow) + .028 * lip - hollow * (.035 + .05 * (1 - e * e)) + .0022 * hollow * (ribs + .6 * rings), fine = .0010 * fbm(x, y, z, 22, s + 21, 3, .6) * (1 - hollow) * r.worn;
    return { r: R + fine, wear: min(1.2, max(-1.2, .5 * fbm(x, y, z, 1.9, s + 30, 3) + .9 * (u - .4) * fade)) * (1 - hollow), hollow };
  };
}

/** `p`: places. `w`, four numbers a corner: wear, share of the drive's face, there (above 0), how thin. `t`: triangles. */
export interface Mesh { p: Float32Array; w: Float32Array; t: Uint32Array }
const empty = (n: number, t: Uint32Array): Mesh => ({ p: new Float32Array(3 * n), w: new Float32Array(4 * n), t });
/** Triangles with every corner kept. */
function among(t: Uint32Array, near: Uint8Array): Uint32Array { let n = 0; const o = new Uint32Array(t.length); for (let i = 0; i < t.length; i += 3) if (near[t[i]!] && near[t[i + 1]!] && near[t[i + 2]!]) { o[n++] = t[i]!; o[n++] = t[i + 1]!; o[n++] = t[i + 2]!; } return o.slice(0, n); }
export function whole(r: ShellRecord, level = 7): Mesh {
  const { v, t } = ico(level), n = v.length / 3, m = empty(n, t), f = relief(r);
  for (let i = 0; i < n; i++) { const x = v[3 * i]!, y = v[3 * i + 1]!, z = v[3 * i + 2]!, a = f(x, y, z); m.p.set([x * a.r, y * a.r, z * a.r], 3 * i); m.w.set([a.wear, a.hollow, 1, 0], 4 * i); }
  return m;
}
/** Two balls still joined: the outline of a charged drop as it splits (an oval of Cassini), new leaves drawn over the waist. */
export function dividing(r: ShellRecord, level = 7, apart = .62): Mesh {
  const { v, t } = ico(level), n = v.length / 3, m = empty(n, t), s = Math.trunc(r.seed), f = relief({ ...r, face: .01 }), a = apart * 1.52;
  for (let i = 0; i < n; i++) {
    const c = v[3 * i]!, c2 = 2 * c * c - 1, R = sqrt(a * a * c2 + sqrt(max(1 - a ** 4 * (1 - c2 * c2), 1e-6))), p = [c * R, v[3 * i + 1]! * R, v[3 * i + 2]! * R], side = Math.sign(c), x = abs(p[0]!), N = unit([p[0]! - a * side * smooth(0, .35, x), p[1]!, p[2]!]), A = f(...N);
    const az = atan2(p[2]!, p[1]!), band = smooth(.62, .1, x), hem = x - .42 - .07 * fbm(cos(az), sin(az), side, 1.6, s + 41, 3), lip = .035 * smooth(.012, -.012, hem) * (1 + (hem < 0 ? .7 * exp(hem / .05) : 0)), pull = .007 * sin(az * 23 + 1.2 * fbm(cos(az), sin(az), 0, 1.2, s + 44, 2)) * band * smooth(0, .1, x + .05), out = (A.r - 1) * (1 - band * .8) + lip + pull;
    m.p.set([.8 * (p[0]! + N[0] * out), .8 * (p[1]! + N[1] * out), .8 * (p[2]! + N[2] * out)], 3 * i); m.w.set([A.wear * (1 - band) - .5 * band, 0, 1, .6 * band], 4 * i);
  }
  return m;
}
/** A shell burst open: leaves one inside another, each torn along its own line and curled back at the tear. */
export function broken(r: ShellRecord, level = 7, leaves = 5, wide = 1.15, to: V3 = [.15, -1, .35]): Mesh {
  const s = Math.trunc(r.seed), { v, t } = ico(level), n = v.length / 3, at = unit(to), e1 = unit(cross(at, [0, 0, 1])), e2 = cross(at, e1), out: Mesh[] = [];
  for (let l = 0; l < leaves; l++) {
    const f = relief({ ...r, seed: s + 13 * l, step: r.step * .8 }), m = empty(n, t), near = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const x = v[3 * i]!, y = v[3 * i + 1]!, z = v[3 * i + 2]!, V: V3 = [x, y, z], c = dot(V, at), a = angle(c), az = atan2(dot(V, e2), dot(V, e1)), ca = cos(az), sa = sin(az), h = l * .37, q = az * 7 / 6.2832 + .35 * fbm(ca, sa, h, 1.2, s + 51 + l, 2);
      const d = a - (wide * (1 - .10 * l) * (1 + .20 * fbm(ca, sa, h, .9, s + 50, 2)) + .16 * abs((q - floor(q)) * 2 - 1) - .08 + .025 * fbm(x, y, z, 7, s + 55 + l, 3)); m.w[4 * i + 2] = d * 10; m.w[4 * i + 3] = .9;
      if (!(d > -.06)) continue;
      near[i] = 1; const A = f(x, y, z), lift = exp(-max(d, 0) / .20), flap = .5 + .5 * tanh(2.2 * fbm(ca, sa, h, 1.1, s + 60 + l, 2)), o = unit([x - at[0] * c, y - at[1] * c, z - at[2] * c]), curl = lift ** 1.5 * (.16 + .34 * flap), R = A.r - .075 * l + .55 * curl;
      m.p.set([x * R + o[0] * .62 * curl, y * R + o[1] * .62 * curl, z * R + o[2] * .62 * curl], 3 * i); m.w[4 * i] = A.wear; m.w[4 * i + 1] = l ? 0 : A.hollow;
    }
    m.t = among(t, near); out.push(m);
  }
  const all: Mesh = { p: new Float32Array(3 * n * leaves), w: new Float32Array(4 * n * leaves), t: new Uint32Array(out.reduce((a, m) => a + m.t.length, 0)) }; let at3 = 0;
  out.forEach((m, l) => { all.p.set(m.p, 3 * n * l); all.w.set(m.w, 4 * n * l); all.t.set(m.t.map(i => i + n * l), at3); at3 += m.t.length; });
  return all;
}
/** A torn-off piece of leaf, centred on itself. */
export function flake(seed: number, level = 6, size = .30): Mesh {
  const { v, t } = ico(level), n = v.length / 3, s = 900 + seed, f = relief({ ...record('astrophage'), ...kept.base, seed: s }), m = empty(n, t), near = new Uint8Array(n), bend = 1.1 * new Generator(s).gauss();
  for (let i = 0; i < n; i++) {
    const x = v[3 * i]!, y = v[3 * i + 1]!, z = v[3 * i + 2]!, a = angle(-x); m.w[4 * i + 2] = -9; m.w[4 * i + 3] = 1; if (a > 1) continue;
    const az = atan2(z, y), d = size * (1 + .20 * fbm(cos(az), sin(az), 0, .8, s, 2)) + .022 * fbm(x, y, z, 6, s + 1, 4) - a; m.w[4 * i + 2] = d * 10; if (!(d > -.05)) continue;
    near[i] = 1; const A = f(x, y, z), Y = y * A.r, Z = z * A.r; m.p.set([x * A.r + 1 + bend * Y * Y + .5 * bend * Y * Z, Y, Z], 3 * i); m.w[4 * i] = A.wear;
  }
  m.t = among(t, near); return m;
}
