/**
 * The Petrova line: cells on their way from a star to its carbon world and back, as strands. Line by line from cloud/star-life (star-life/arc.py, `Arc`; stars-look/threads.h, `line_points`; solar.h, `Bfield`, `untwist`),
 * with its chance, NumPy's own, so that the same seeds give the same strands. Lengths in radii of the star, right-handed, z the star's pole, the world's orbit in the plane z = 0.
 * Way out: up the open field near a pole to where the field lets go, then a turn to the place where the world will be. Speed grows for half the way and falls for the other half, so strands thin out in the middle. Near the star every
 * drive points at the star, near the world at the world, whichever way a cell goes. Way back: to the star's sunward middle latitudes.
 * What moves with the clock is not stored here: lumps travel with the cells, and petrova-points.wgsl works them out from the hour.
 */
import { Generator, interp } from '../small/numpy';
import { AU, DAY, lobe } from './old/cell';
import { makeCloths, type Cloths } from './veil';

export type V3 = [number, number, number];
/** A star's field: poles under the surface (place and strength, four numbers each), its dipole, where the field lets go, and twists (axis, angle, width, height). */
export interface StarField { poles: readonly (readonly number[])[]; m: readonly number[]; rss: number; twists: readonly (readonly number[])[] }
export interface ArcAsk {
  field: StarField; /** m */ radiusM: number; seed: number; /** strands on the way out; half as many come back */ strands: number;
  /** angle of the world on its orbit, its distance (au), its radius (m), its year (days) */ planet: number; au: number; planetM: number; yearDays: number;
  /** cells a second each way, seconds in flight, W in the line each way (rules.ts) */ out: number; back: number; flight: number; powerOut: number; powerBack: number;
  /** half width of the stream mid-way, radii */ wide?: number;
}
/** Places kept along a strand: every third of the study's 520. */
export const PLACES = 520, KEPT = 3, POINTS = (PLACES - 1) / KEPT + 1;
/** Eight numbers a point: place, half width; the way its driving face looks times how hard it drives (0 to 1), depth in visible light for a length of one radius before the lumps. Four a strand: phases of its three lumps, 1 on the way out. */
export interface ArcMade { points: Float32Array<ArrayBuffer>; strands: Float32Array<ArrayBuffer>; /** the world's place */ at: V3; /** W a cell gives in the line over its shadow (m2), out and back: depth times this times the lobe is the line's light. */ shine: Float32Array<ArrayBuffer>; /** as veils (veil.ts) */ paths: Cloths['paths']; cloths: Cloths['rows']; middle: Cloths['middle'] }
/** Shadow of a cell, m2. */
export const SHADOW = Math.PI * 25e-12;
/** Days between lumps, their strengths, and the even share: log density = sum of strength x sine - .3. */
export const LUMPS = [[1.9, .55], [.47, .45], [.16, .30]] as const, LUMP_MEAN = -.3;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.sqrt(dot(a, a)), unit = (a: V3): V3 => { const l = Math.max(len(a), 1e-30); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], go = (a: V3, k: number, b: V3): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const list = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** The field and the lines in it. */
export class Lines {
  private readonly q: Float64Array;
  constructor(private readonly s: StarField) { this.q = Float64Array.from(s.poles.flat()); }
  at(p: V3): V3 {
    const { m, rss } = this.s, r2 = dot(p, p), r = Math.sqrt(r2), a = 3 * (p[0] * m[0]! + p[1] * m[1]! + p[2] * m[2]!) / (r2 * r2 * r), c = 1 / (r2 * r) - 1 / rss ** 3, q = this.q;
    let x = p[0] * a - m[0]! * c, y = p[1] * a - m[1]! * c, z = p[2] * a - m[2]! * c;
    for (let i = 0; i < q.length; i += 4) { const X = p[0] - q[i]!, Y = p[1] - q[i + 1]!, Z = p[2] - q[i + 2]!, d = X * X + Y * Y + Z * Z, k = q[i + 3]! / (d * Math.sqrt(d)); x += k * X; y += k * Y; z += k * Z; }
    return [x, y, z];
  }
  /** Twists turn the space about an axis by an angle that depends only on the distance from it and the height. */
  private turn(p: V3, sign: 1 | -1): V3 {
    const t = this.s.twists;
    for (let j = 0; j < t.length; j++) {
      const w = t[sign < 0 ? j : t.length - 1 - j]!, k: V3 = [w[0]!, w[1]!, w[2]!], c = dot(p, k); if (c <= 0) continue;
      const rho2 = Math.max(dot(p, p) - c * c, 0); if (rho2 > 9 * w[4]! ** 2) continue;
      const u = Math.max(c - 1, 0) / w[5]!, a = sign * w[3]! * Math.exp(-rho2 / w[4]! ** 2) * u / (1 + u * u); if (Math.abs(a) <= 1e-4) continue;
      const cs = Math.cos(a), sn = Math.sin(a), x = cross(k, p), e = c * (1 - cs); p = [p[0] * cs + x[0] * sn + k[0] * e, p[1] * cs + x[1] * sn + k[1] * e, p[2] * cs + x[2] * sn + k[2] * e];
    }
    return p;
  }
  /** `n` places evenly along the line through p, from the foot where the field comes out; `open`: one end never comes down. */
  line(p: V3, n: number): { at: V3[]; open: boolean } {
    const start = this.turn(p, -1), sides: V3[][] = [[], []], shut = [false, false];
    for (const g of [0, 1] as const) {
      let a = start;
      for (let k = 0; k < 1500; k++) {
        const r = len(a), h = r - 1; if (h <= 0 && k) { sides[g]!.push([a[0] / r, a[1] / r, a[2] / r]); shut[g] = true; break; }
        sides[g]!.push(a); if (r > this.s.rss) break;
        const ds = clamp(.10 * h + .0010, .0010, .03) * (g ? 1 : -1); a = go(a, ds, unit(this.at(go(a, .5 * ds, unit(this.at(a))))));
      }
    }
    let all = [...sides[0]!.reverse(), ...sides[1]!.slice(1)]; if (!shut[0] && shut[1]) all.reverse(); all = all.map(a => this.turn(a, 1));
    const s = [0]; for (let i = 1; i < all.length; i++) s.push(s[i - 1]! + len(go(all[i]!, -1, all[i - 1]!)));
    const at: V3[] = [], L = s[s.length - 1]!;
    for (let i = 0, j = 0; i < n; i++) { const x = L * i / (n - 1); while (j + 2 < all.length && s[j + 1]! < x) j++; const b = all[j + 1]; at.push(b ? go(all[j]!, clamp((x - s[j]!) / Math.max(s[j + 1]! - s[j]!, 1e-9), 0, 1), go(b, -1, all[j]!)) : all[0]!); }
    return { at, open: !(shut[0] && shut[1]) };
  }
}

/** Share of the way at each place: fine near both ends. */
export const WAY = Float64Array.from({ length: PLACES }, (_, i) => { const u = i === PLACES - 1 ? 1 : i / (PLACES - 1); return u < .5 ? .5 * (2 * u) ** 3 : 1 - .5 * (2 - 2 * u) ** 3; });
/** Share of the time in flight there. */
export const hourAt = (f: number): number => f < .5 ? .5 * Math.sqrt(2 * f) : 1 - .5 * Math.sqrt(2 - 2 * f);

/** Waves read at WAY: a table for each, so that no sine is worked out twice. */
const SINES = list(9, j => ({ c: WAY.map(x => Math.cos(Math.PI * (j + 1) * x)), s: WAY.map(x => Math.sin(Math.PI * (j + 1) * x)) }));
/** n smooth curves with about k bends, spread 1. */
function waves(g: Generator, n: number, k: number, fall = .8): Float64Array[] {
  const out = list(n, () => new Float64Array(PLACES)); let all = 0;
  for (let j = 1; j <= k; j++) {
    const a = j ** -fall; all += a * a; const c = list(n, () => g.gauss()), s = list(n, () => g.gauss()), w = SINES[j - 1]!;
    out.forEach((o, i) => { for (let x = 0; x < PLACES; x++) o[x]! += a * (c[i]! * w.c[x]! + s[i]! * w.s[x]!); });
  }
  const l = Math.sqrt(all); for (const o of out) for (let x = 0; x < PLACES; x++) o[x]! /= l; return out;
}
/** np.gradient along a strand, made a direction. */
const ways = (W: V3[]): V3[] => W.map((_, i) => { const a = W[Math.max(i - 1, 0)]!, b = W[Math.min(i + 1, W.length - 1)]!; return unit(go(b, -1, a)); });

export interface Strand { W: V3[]; wide: Float64Array; /** cells a m3 on its axis, before the lumps */ dens: Float64Array; face: V3[]; push: Float64Array; phase: V3; /** The tuft it belongs to, and its part of all cells that fly this way. */ own: number; share: number }
/** All strands one way, in full: 520 places each. */
export function strands(a: ArcAsk, out: boolean): Strand[] {
  const n = out ? a.strands : Math.floor(a.strands / 2), g = new Generator([a.seed, out ? 1 : 0]), L = new Lines(a.field), R = a.radiusM, d = a.au * AU / R, Rp = a.planetM / R, w = 2 * Math.PI / (a.yearDays * DAY), T = a.flight, wide0 = a.wide ?? 2.3, rate = out ? a.out : a.back, normal = (m: number, s: number) => m + s * g.gauss();
  // Where strands begin: a few roots, each a tuft of neighbouring field lines.
  const k = Math.max(Math.floor(n / 34), 3), own = list(n, () => g.integer(k)), size = list(k, () => Math.exp(normal(0, .5))); let r: V3[] = [];
  if (out) while (r.length < k) { const all = list(300, (): V3 => unit([g.gauss() * .34, g.gauss() * .34, g.gauss() * .05 + 1])); r.push(...all.filter(x => { const l = L.line(go([0, 0, 0], 1.0005, x), 40); return l.open && len(l.at[39]!) > 2; })); }
  else { const la = list(k, () => normal(0, .40)), lo = list(k, () => a.planet + normal(.1, .55)); r = la.map((x, i) => [Math.cos(x) * Math.cos(lo[i]!), Math.cos(x) * Math.sin(lo[i]!), Math.sin(x)]); }
  r = r.slice(0, k);
  const feet = own.map((o): V3 => { const q: V3 = [normal(0, .034), normal(0, .034), normal(0, .034)]; return unit(go(r[o]!, size[o]!, q)); });
  // Field lines that do not leave are not followed: such cells go straight up.
  const starts = feet.map(f => { const l = L.line(go([0, 0, 0], 1.0005, f), 40); return l.open && len(l.at[0]!) < 1.05 && len(l.at[39]!) > 2 ? l.at : list(40, i => go([0, 0, 0], 1 + 1.4 * i / 39, f)); });

  const sg = out ? 1 : -1, z: V3 = [0, 0, 1], goal: V3 = [d * Math.cos(a.planet), d * Math.sin(a.planet), 0], head = unit(goal), e = cross(z, head), F = WAY;
  const lines = starts.map((P): { W: V3[]; long: number } => {
    const o1 = g.gauss() * Rp * .42, o2 = g.gauss() * Rp * .42, B = go(go(goal, o1, e), o2, z), A = P[39]!, da = unit(go(P[39]!, -1, P[38]!)).map(x => x * d * (out ? .32 : .22)) as V3, db = go(go(go([0, 0, 0], d * .85, head), -sg * d * .16, e), -d * (out ? .10 : .02), z);
    const V = [...P]; for (let i = 1; i < 260; i++) { const t = i / 259, t2 = t * t, t3 = t2 * t; V.push(go(go(go(go([0, 0, 0], 2 * t3 - 3 * t2 + 1, A), t3 - 2 * t2 + t, da), 3 * t2 - 2 * t3, B), t3 - t2, db)); }
    const s = new Float64Array(V.length); for (let i = 1; i < V.length; i++) s[i] = s[i - 1]! + len(go(V[i]!, -1, V[i - 1]!));
    const long = s[V.length - 1]!, axes = [0, 1, 2].map(c => Float64Array.from(V, v => v[c]!)); return { long, W: Array.from(F, (f): V3 => [interp(f * long, s, axes[0]!), interp(f * long, s, axes[1]!), interp(f * long, s, axes[2]!)]) };
  });
  // Sideways: strands stray by small differences in push, gather in braids that wind about each other, and draw together at the end.
  const env = F.map(f => wide0 * (4 * f * (1 - f)) ** .85), dice = list(4, j => new Generator([g.integer(1 << 30), j])), braids = [waves(dice[0]!, k, 5), waves(dice[1]!, k, 5)], alone = [waves(dice[2]!, n, 9), waves(dice[3]!, n, 9)];
  const lump1 = list(k, () => 6.28 * g.random()), lump2 = list(k, () => 6.28 * g.random()), lump2own = list(n, () => normal(0, .5)), lump3 = list(n, () => 6.28 * g.random()), stout = list(n, () => Math.exp(normal(0, .55))), share = list(n, () => Math.exp(normal(0, 1.1))), all = share.reduce((x, y) => x + y, 0), mid = list(n, () => .5 + normal(0, .022));
  return lines.map(({ W: W0, long }, i): Strand => {
    const tan0 = ways(W0), W = W0.map((p, x): V3 => {
      const e1 = unit(cross(tan0[x]!, z)), e2 = cross(tan0[x]!, e1), off = (j: 0 | 1) => env[x]! * (.62 * braids[j]![own[i]!]![x]! + .26 * alone[j]![i]![x]!) * (j ? .7 : 1), u = hourAt(F[x]!);
      // Each cell is bound for where the world will be when it lands and must have its speed by then; seen at one moment the stream is bowed by v T u (1 - u)^2.
      const q = go(go(go(p, off(0), e1), off(1), e2), sg * w * T * d * u * (1 - u) ** 2, e), rr = len(q); return go([0, 0, 0], Math.max(rr, 1.0005) / rr, q);
    }), tan = ways(W), D = long * R, wide = new Float64Array(PLACES), dens = new Float64Array(PLACES), push = new Float64Array(PLACES);
    for (let x = 0; x < PLACES; x++) {
      const f = F[x]!, h = len(W[x]!) - 1, half = f < .5 ? f : 1 - f, v = Math.sqrt((2 * D / T * Math.sqrt(2 * half)) ** 2 + 1.2e4 ** 2);
      wide[x] = ((.0016 + .0042 * clamp(h, 0, 4)) * (1 - .93 * f ** 40) + .024 * env[x]!) * stout[i]!; dens[x] = rate * share[i]! / all / (Math.PI * (wide[x]! * R) ** 2 * v); push[x] = smooth(0, .035, Math.abs(f - mid[i]!));
    }
    return { W, wide, dens, face: tan.map((t, x): V3 => F[x]! < mid[i]! ? [-t[0], -t[1], -t[2]] : t), push, phase: [lump1[own[i]!]!, lump2[own[i]!]! + lump2own[i]!, lump3[i]!], own: own[i]!, share: share[i]! / all };
  });
}
/** Density of the lumps at a place, `day` days after the moment the study shows. */
export const lumpAt = (f: number, out: boolean, flight: number, day: number, phase: readonly number[]): number => { const u = hourAt(f), x = (out ? u : 1 - u) * flight / DAY - day; return Math.exp(LUMPS.reduce((s, [every, strong], i) => s + strong * Math.sin(2 * Math.PI * x / every + phase[i]!), LUMP_MEAN)); };
/** The far stars of the band as the study scattered them (scene_arc.py `stars`): direction on its axes and light, those bright enough to be seen. It gave brightness in turn to what its camera saw; here the camera of the approved
 * picture has the first turn and the rest follows, so that no star changes as the eye moves. */
export function farStars(view: { rows: readonly [V3, V3, V3]; focal: number; width: number; height: number }, seed = 5, n = 1200, top = .15, least = .004): Float32Array<ArrayBuffer> {
  const g = new Generator(seed), all = list(60 * n, (): V3 => unit([g.gauss(), g.gauss(), g.gauss()])), [r, u, f] = view.rows, out: number[] = [];
  const seen = all.map(d => { const z = dot(d, f), x = dot(d, r) / z * view.focal + view.width / 2, y = view.height / 2 - dot(d, u) / z * view.focal; return z > .2 && x > 1 && y > 1 && x < view.width - 2 && y < view.height - 2; });
  for (const now of [true, false]) all.forEach((d, i) => { if (seen[i] !== now) return; const b = Math.min(top * .006 / g.random(), top * 3); if (b >= least) out.push(...d, b); });
  return Float32Array.from(out);
}
/** Light in the line for a length of one radius, W/m2/sr, from a depth: what a cell gives, over its shadow, by the lobe of its face. */
export const lineLight = (depth: number, shine: number, face: V3, to: V3): number => { const p = len(face); return p > 0 ? depth * shine * p * lobe(dot(face, to) / p) : 0; };

export function makeArc(a: ArcAsk): ArcMade {
  const sets = [strands(a, true), strands(a, false)], n = sets[0]!.length + sets[1]!.length, points = new Float32Array(n * POINTS * 8), rows = new Float32Array(n * 4), d = a.au * AU / a.radiusM; let i = 0;
  sets.forEach((set, back) => { for (const s of set) {
    for (let p = 0; p < POINTS; p++) { const x = p * KEPT, W = s.W[x]!, f = s.face[x]!, k = s.push[x]!; points.set([W[0], W[1], W[2], s.wide[x]!, f[0] * k, f[1] * k, f[2] * k, s.dens[x]! * SHADOW * a.radiusM], (i * POINTS + p) * 8); }
    rows.set([...s.phase, back ? 0 : 1], 4 * i++);
  } });
  const { paths, rows: cloths, middle } = makeCloths(sets);
  return { paths, cloths, middle, points, strands: rows, at: [d * Math.cos(a.planet), d * Math.sin(a.planet), 0], shine: Float32Array.of(a.powerOut / Math.max(a.out, 1e-30) / a.flight / SHADOW, a.powerBack / Math.max(a.back, 1e-30) / a.flight / SHADOW) };
}
