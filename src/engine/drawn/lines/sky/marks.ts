/**
 * The first engine's deep field and foreground stars in one view (kernels/sky.ts there), number for number; the lens passes are left out. A galaxy is culled, thinned where the host hides it,
 * and drawn as dots of a small disc and one of the owner's sketches laid on its plane; a star is a core with four spikes. The eye is handed in: the old camera gives the old numbers
 * (first-engine.test.ts), and ours is `eyeOf`. Everything comes out in px of a page whose short side is 800.
 */
import { CAM, PLATE, UNIT_SCALE } from '../camera';
import { KNOT_POOL } from '../classes';
import { cosF, randGaussF, sinF } from '../f32math';
import type { NoiseField } from '../noise';
import { randF32 } from '../../../../core/random/rng';
import { LIT_DISC_MAX, LIT_DOT_FILL, LIT_DRAWN_MIN, LIT_SPIKE_LEN, LIT_SPIKE_SLOTS, LIT_SPIKE_W, SKY_NP_MAX, SKY_NP_MIN, type BgGalaxy, type FgStar, type SkyCatalogue, type skyItems } from './index';
import { Stream } from '../galaxy/streams';
import { smWarp } from '../galaxy/warp';

const f = Math.fround, TAU = f(2 * Math.PI), sqrt = (x: number) => f(Math.sqrt(x)), clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
type M2 = [number, number, number, number];
/** The numbers a galaxy's stream index reserves for its dots (np ≤ 150 < 256). */
const SKY_DOT_STRIDE = 256;
/** `at`: a point's place on the page, how much larger it is than at home (`k`) and how far off. `turn`: a direction as seen, z towards the eye. `scale`: px a unit at home. */
export interface Eye { at(x: number, y: number, z: number): { q: [number, number]; k: number; depth: number }; turn(x: number, y: number, z: number): [number, number, number]; /** Cosine and sine of the page's own roll, when `turn` leaves it out. */ roll: [number, number]; scale: number; wide: number; high: number; /** Nearest a galaxy of the deep field may be. */ near(p: { k: number; depth: number }): boolean; persp: boolean }
/**
 * Our camera. From far off ours is a long lens, in which this near sky would hold nothing; the first engine never saw it from farther than its 30 units, so from beyond them the sky is seen
 * from 30 units in our direction, at our size on the page. Nearer than that the two are the same camera. `u`: the drawn stage's uniform (stage.ts drawnUniform); `home`: distance at which marks have their plain size.
 */
export function eyeOf(u: ArrayLike<number>, w: number, h: number, home: number): Eye {
  const s = PLATE / Math.min(w, h), focal = u[15]! * s, row = (o: number, x: number, y: number, z: number) => u[o]! * x + u[o + 1]! * y + u[o + 2]! * z, off = [-u[12]!, -u[13]!, -u[14]!] as const, o = focal / (u[11]! - row(8, ...off)), mid = [u[3]! * s + row(0, ...off) * o, u[7]! * s + row(4, ...off) * o] as const;
  return { roll: [1, 0], scale: focal / home, wide: w * s, high: h * s, persp: true, near: p => p.depth >= CAM / .8, turn: (x, y, z) => [row(0, x, y, z), row(4, x, y, z), row(8, x, y, z)],
    at(x, y, z) { const a = x - u[12]!, b = y - u[13]!, c = z - u[14]!, depth = u[11]! - row(8, a, b, c), m = focal / depth; if (home <= CAM) return { q: [u[3]! * s + row(0, a, b, c) * m, u[7]! * s + row(4, a, b, c) * m], k: home / depth, depth };
      const far = CAM - row(8, x, y, z), k = CAM / far, g = focal / home * k; return { q: [mid[0] + row(0, x, y, z) * g, mid[1] + row(4, x, y, z) * g], k, depth: far }; } };
}

/** The most that anything of the sky has moved on a page between two eyes, px of a page whose short side is 800. The old camera stands 30 units off, so a turn moves the sky by that times its size. */
export function moved(a: Eye, b: Eye): number {
  const o = a.at(0, 0, 0).q, p = b.at(0, 0, 0).q; let turn = 0; for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) { const x = a.turn(v[0], v[1], v[2]), y = b.turn(v[0], v[1], v[2]); turn = Math.max(turn, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])); }
  return Math.hypot(o[0] - p[0], o[1] - p[1]) + turn * CAM * Math.max(a.scale, b.scale) + Math.abs(a.scale / b.scale - 1) * Math.hypot(a.wide, a.high) / 2 + Math.abs(a.wide - b.wide) + Math.abs(a.high - b.high);
}
export interface SkyMarks { /** x, y, tile, size, turn. */ dots: number[]; /** Sketches: a drawing with its matrix and place, pen .42. */ rows: { item: number; x: number; y: number; m: M2; ps: number }[]; /** Cores and spikes of stars: x, y, turn, length, width, strength. */ stars: number[] }
interface Input { eye: Eye; cat: Pick<SkyCatalogue, 'bg' | 'fg'>; items: ReturnType<typeof skyItems>; key: number; /** 1 + 2 x the host's bulge. */ thin: number; massive: boolean; pool: Uint32Array; dotBase: Float32Array; wobble: number; noise: NoiseField }

/** A galaxy's own number in [0, 1): an integer hash. */
const hashUnit = (b: number) => f(f(Math.imul(b, 2654435761) >>> 8) / 16777216);
const HOST_THICK = 0.15;
/** `skyAuto` (ADR 0122): the deep field thins where the host's own stars hide it. */
function thinProb(eye: Eye, thin: number, qx: number, qy: number): number {
  const h = eye.at(0, 0, 0), c1 = eye.turn(1, 0, 0), c2 = eye.turn(0, 1, 0); if (!(h.depth > 0)) return 1; const kh = h.k, sc = eye.scale, fk = f(sc * kh), [cp, sp] = eye.roll, on = (v: readonly number[]) => [f(PLATE / 2 + f(f(f(v[0]! * cp) - f(v[1]! * sp)) * fk)), f(PLATE / 2 + f(f(f(v[0]! * sp) + f(v[1]! * cp)) * fk))], a = on(c1), b = on(c2), hq = h.q;
  const m00 = f(a[0]! - PLATE / 2), m10 = f(a[1]! - PLATE / 2), m01 = f(b[0]! - PLATE / 2), m11 = f(b[1]! - PLATE / 2), e = f(f(f(HOST_THICK * HOST_THICK) * f(sc * kh)) * f(sc * kh));
  const A = f(f(f(m00 * m00) + f(m01 * m01)) + e), B = f(f(m00 * m10) + f(m01 * m11)), C = f(f(f(m10 * m10) + f(m11 * m11)) + e), dx = f(qx - hq[0]), dy = f(qy - hq[1]), det = f(f(A * C) - f(B * B));
  const r2 = f(f(f(f(C * f(dx * dx)) - f(f(2 * B) * f(dx * dy))) + f(A * f(dy * dy))) / det), R = f(sqrt(r2)), sig = f(Math.exp(f(-R)) + f(f(thin - 1) * Math.exp(f(f(-R) / f(0.3)))));
  return f(f(0.15) + f(f(0.85) * Math.exp(f(f(-3) * sig))));
}
/** The basis of the plane with normal n (app23.js:L861), f32. */
function basis(n: readonly number[]): [[number, number, number], [number, number, number]] {
  const [n0, n1, n2] = n as [number, number, number], tall = Math.abs(n2) < f(0.9), a0 = tall ? 0 : 1, a2 = tall ? 1 : 0, c0 = f(f(n1 * a2) - f(n2 * 0)), c1 = f(f(n2 * a0) - f(n0 * a2)), c2 = f(f(n0 * 0) - f(n1 * a0)), l = sqrt(f(f(f(c0 * c0) + f(c1 * c1)) + f(c2 * c2))), e0 = f(c0 / l), e1 = f(c1 / l), e2 = f(c2 / l);
  return [[e0, e1, e2], [f(f(n1 * e2) - f(n2 * e1)), f(f(n2 * e0) - f(n0 * e2)), f(f(n0 * e1) - f(n1 * e0))]];
}
const mul2 = (A: M2, B: M2): M2 => [f(f(A[0] * B[0]) + f(A[2] * B[1])), f(f(A[1] * B[0]) + f(A[3] * B[1])), f(f(A[0] * B[2]) + f(A[2] * B[3])), f(f(A[1] * B[2]) + f(A[3] * B[3]))];
const Rm = (c: number, s: number): M2 => [c, s, f(-s), c];
/** `orient` (app23.js:L863): the plane with normal `n` laid on the plate at `size`, foreshortened by |n_z| (at least `flat`), mirrored when it faces away. */
function orientF(eye: Eye, n: readonly number[], size: number, spin: number, flat: number): M2 {
  const nv = eye.turn(n[0]!, n[1]!, n[2]!), cosI = Math.abs(nv[2]), rho = sqrt(f(f(nv[0] * nv[0]) + f(nv[1] * nv[1]))), c0 = rho > 0 ? f(nv[0] / rho) : 1, s0 = rho > 0 ? f(nv[1] / rho) : 0, [cp, sp] = eye.roll, fl = f(size * Math.max(f(flat), cosI));
  let M = mul2(Rm(f(-f(f(s0 * cp) + f(c0 * sp))), f(f(c0 * cp) - f(s0 * sp))), [size, 0, 0, fl]); M = mul2(M, [nv[2] < 0 ? -1 : 1, 0, 0, 1]); return mul2(M, Rm(cosF(spin), sinF(spin)));
}

export function skyMarks(X: Input): SkyMarks {
  const { eye } = X, sc = eye.scale, zf = f(sc / UNIT_SCALE), out: SkyMarks = { dots: [], rows: [], stars: [] }, nDot = X.pool.length - KNOT_POOL;
  X.cat.bg.forEach((g: BgGalaxy, b) => {
    const p = eye.at(g.w[0], g.w[1], g.w[2]); if (p.depth < 2 || !eye.near(p)) return; const m = f(f(120) * zf), [qx, qy] = p.q; if (!(qx > -m && qx < f(eye.wide + m) && qy > -m && qy < f(eye.high + m))) return;
    const appR = f(f(g.rad * p.k) * sc); if (appR > 140 || X.thin > 0 && !(hashUnit(b) < thinProb(eye, X.thin, qx, qy))) return; const np = clamp(Math.floor(f(appR * f(2.2)) + 0.5), SKY_NP_MIN, SKY_NP_MAX), B = basis(g.n), word = Math.round(((g.disc ?? LIT_DISC_MAX) / LIT_DISC_MAX) * 255), disc = g.tint === undefined ? Infinity : f(f(f(word) / f(255)) * f(LIT_DISC_MAX));
    for (let j = 0; j < np; j++) {
      const idx = (b * SKY_DOT_STRIDE + j) >>> 0, r = (d: number) => randF32(X.key, Stream.skyDots, idx, d), gs = (d: number) => randGaussF(X.key, Stream.skyDots, idx, d); let lx: number, ly: number, lz: number;
      if (r(0) < g.bulge) { const sq = sqrt(Math.min(r(1), f(0.97))), br = f(f(f(0.18) * sq) / f(1 - sq)), z = f(f(2 * r(2)) - 1), t = f(r(3) * f(6.28318)), q = sqrt(f(1 - f(z * z))); lx = f(f(q * cosF(t)) * br); ly = f(f(q * sinF(t)) * br); lz = f(f(z * br) * f(0.8)); }
      else {
        let R2 = f(f(-0.35) * f(Math.log(f(f(r(1) * r(2)) + f(1e-9))))), th = f(r(3) * f(6.28));
        if (r(4) < f(0.55)) th = f(f(f(f(Math.log(f(f(R2 / f(0.08)) + 1))) / f(0.45)) + f(Math.PI * Math.floor(f(r(5) * 2)))) + f(gs(6) * f(0.35)));
        if (R2 > disc) continue; R2 = Math.min(R2, f(1.6)); lx = f(R2 * cosF(th)); ly = f(R2 * sinF(th)); lz = f(gs(8) * f(0.05));
      }
      const wx = f(g.w[0] + f(g.rad * f(f(f(lx * B[0][0]) + f(ly * B[1][0])) + f(lz * g.n[0])))), wy = f(g.w[1] + f(g.rad * f(f(f(lx * B[0][1]) + f(ly * B[1][1])) + f(lz * g.n[1])))), wz = f(g.w[2] + f(g.rad * f(f(f(lx * B[0][2]) + f(ly * B[1][2])) + f(lz * g.n[2]))));
      const q = eye.at(wx, wy, wz).q, t = X.pool[KNOT_POOL + Math.floor(f(r(10) * nDot))] ?? 0, k = f(f(0.62) * Math.max(f(0.6), Math.min(f(1.3), zf))), [px, py] = smWarp(q[0], q[1], X.wobble, X.noise); out.dots.push(px, py, t, f((X.dotBase[t] ?? 0) * k), f(r(11) * f(6.28)));
    }
    if (g.tint !== undefined && appR < LIT_DRAWN_MIN) return; const item = X.items[g.item]; if (!item) return; let M0 = orientF(eye, g.n, f(appR * f(2.1)), g.spin, item.smooth ? 0.5 : 0.12);
    if (X.massive) { const h0 = eye.at(0, 0, 0), dx = f(qx - h0.q[0]), dy = f(qy - h0.q[1]), h = sqrt(f(f(dx * dx) + f(dy * dy))), gam = Math.min(f(0.45), f(f(f(0.35) * f(f(1.3) * sc)) / (h || 1))), cph = h ? f(-f(dy / h)) : 0, sph = h ? f(dx / h) : 1; M0 = mul2(mul2(mul2(Rm(cph, sph), [f(1 + gam), 0, 0, f(1 - gam)]), Rm(cph, f(-sph))), M0); }
    for (let a = 0; a < (item.arms ? g.na : 1); a++) { const ang = f(f(TAU * a) / g.na); out.rows.push({ item: g.item, x: qx, y: qy, m: item.arms ? mul2(M0, Rm(cosF(ang), sinF(ang))) : M0, ps: f(0.42) }); }
  });
  X.cat.fg.forEach((s: FgStar) => {
    const p = eye.at(s.w[0], s.w[1], s.w[2]); if (p.depth < 3) return; const q = p.q; if (!(q[0] > -40 && q[0] < eye.wide + 40 && q[1] > -40 && q[1] < eye.high + 40)) return;
    // Out of focus (ADR 0090): a star near the camera is larger and fainter.
    const near = f(p.k / f(0.42)), size = f(s.size * Math.min(eye.persp ? f(3) : f(2.2), near)), tt = eye.persp ? Math.min(1, Math.max(0, f(f(near - f(1.1)) / f(1.3)))) : 0, alpha = eye.persp ? f(1 - f(f(0.45) * f(f(tt * tt) * f(3 - f(2 * tt))))) : 1, [px, py] = smWarp(q[0], q[1], X.wobble, X.noise), core = f(Math.min(f(6), f(f(1.5) + f(f(0.06) * size))) / f(LIT_DOT_FILL)), w = f(f(LIT_SPIKE_W) / f(LIT_DOT_FILL));
    out.stars.push(px, py, s.rot, core, core, alpha); for (let j = 0; j < Math.min(4, LIT_SPIKE_SLOTS - 1); j++) { const ang = f(s.rot + f(f(Math.PI / 2) * j)), len = f(f(size * f(LIT_SPIKE_LEN)) * 1), half = f(len * f(0.5)); out.stars.push(f(px + f(cosF(ang) * half)), f(py + f(sinF(ang) * half)), ang, f(len / f(LIT_DOT_FILL)), w, alpha); }
  });
  return out;
}
