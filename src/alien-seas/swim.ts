/**
 * How the animals of the alien seas swim: the old maker's own rules (core/planet-ocean/src/alien/fauna.rs: `Track`, `Hunt`, `member`), closed forms of time, so that any moment can be asked for alone. A group follows a round,
 * a member keeps its spot in it, wanders about that and gives way to a hunter; a stroke is counted from the way swum. The maker says who there is (`swims` in core/src/lib.rs); at the clock's zero all is where its picture had it.
 */
import type { V3 } from '../craft/laid/scene';
import { type Moment, phase, rate, type Rate } from '../universe/clock';
import type { Reader } from './seas';

/** Shapes of one stroke. */
export const STAGES = 12;
export interface Swarm {
  /** 0 a group, 1 who hunts it, 2 one that goes its own way. */ role: number; at: V3; head: number; /** Of its round, 1/m; the other way where negative. */ bend: number; /** m/s */ u: number; heave: number; /** The maker's clock at our zero, s. */ since: number;
  count: number; seed: number; len: number; /** Strokes a second of a body of size 1. */ beats: number; bell: boolean; hunt?: { reach: number; u: number; start: number; tilt: number; big: number }; /** How much higher it goes at sixteen spots of its round, m. */ lift: number[];
}
export interface Mover { swarm: number; i: number; /** The first shape of its stroke. */ first: number; id: number; tone: number; glow: number; size: number; /** How far in its stroke. */ ph: number; m: number[]; lamps: { p: V3; r: number; i: V3 }[] }
export interface Swimming { swarms: Swarm[]; movers: Mover[] }

export function swimmingOf(r: Reader): Swimming {
  if (r.word() !== STAGES) throw new Error('A stroke has other stages than the engine knows');
  const swarms = r.list((): Swarm => { const o = { role: r.word(), at: r.three(), head: r.one(), bend: r.one(), u: r.one(), heave: r.one(), since: r.one(), count: r.word(), seed: r.word(), len: r.one(), beats: r.one(), bell: r.one() > 0 }, [reach, u, start, tilt, big] = [r.one(), r.one(), r.one(), r.one(), r.one()]; return { ...o, ...reach > 0 && { hunt: { reach, u, start, tilt, big } }, lift: [...r.floats(16)] }; });
  const movers = r.list((): Mover => ({ swarm: r.word(), i: r.word(), first: r.word(), id: r.word(), tone: r.one(), glow: r.one(), size: r.one(), ph: r.one(), m: [...r.floats(12)], lamps: r.list(() => ({ p: r.three(), r: r.one(), i: r.three() })) }));
  return { swarms, movers };
}

/** planet-water/src/noise.rs */
export function hash(x: number, y: number, z: number, s: number): number {
  const rot = (v: number, n: number) => v << n | v >>> 32 - n; let h = Math.imul(x, 0x9E3779B1) ^ rot(Math.imul(y, 0x85EBCA77), 13) ^ rot(Math.imul(z, 0xC2B2AE3D), 7) ^ Math.imul(s, 0x27D4EB2F);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); return (h ^ h >>> 15) >>> 0;
}
export const share = (h: number): number => (h >>> 8) / 16777216;
const G2 = [[1, 0], [0.9239, 0.3827], [0.7071, 0.7071], [0.3827, 0.9239], [0, 1], [-0.3827, 0.9239], [-0.7071, 0.7071], [-0.9239, 0.3827], [-1, 0], [-0.9239, -0.3827], [-0.7071, -0.7071], [-0.3827, -0.9239], [0, -1], [0.3827, -0.9239], [0.7071, -0.7071], [0.9239, -0.3827]] as const;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), mod = (a: number, n: number) => ((a % n) + n) % n;
/** Its noise in the plane, y gone on by `by`; it comes round after `round` cells, and is the maker's own for as long before. 0: never. */
export function grad2(x: number, y: number, s: number, by = 0, round = 0): number {
  const i = Math.floor(x), base = Math.floor(y), z = y + by, j = Math.floor(z), f = x - i, g = z - j, u = fade(f), v = fade(g), row = round ? (n: number) => base + mod(n - base, round) : (n: number) => n;
  const c = (a: number, b: number) => { const d = G2[hash(i + a, row(j + b), 0, s) >>> 28]!; return d[0] * (f - a) + d[1] * (g - b); }, a = c(0, 0), b = c(1, 0), d = c(0, 1), e = c(1, 1), p = a + (b - a) * u;
  return 1.45 * (p + (d + (e - d) * u - p) * v);
}
/** The same with the running way first. */
const along = (y: number, x: number, s: number, by: number, round: number): number => {
  const i = Math.floor(x), base = Math.floor(y), z = y + by, j = Math.floor(z), f = z - j, g = x - i, u = fade(f), v = fade(g), row = (n: number) => base + mod(n - base, round);
  const c = (a: number, b: number) => { const d = G2[hash(row(j + a), i + b, 0, s) >>> 28]!; return d[0] * (f - a) + d[1] * (g - b); }, a = c(0, 0), b = c(1, 0), d = c(0, 1), e = c(1, 1), p = a + (b - a) * u;
  return 1.45 * (p + (d + (e - d) * u - p) * v);
};

const TAU = 2 * Math.PI;
/** Everything that wanders comes round after so long, s: 256 and 80 cells of the maker's noises. */
export const ROUND_S = 1600;
interface Rates { turn: Rate; heave: Rate; hunt: Rate; wander: Rate }
const rates = new WeakMap<Swarm, Rates>();
const ratesOf = (g: Swarm): Rates => { let r = rates.get(g); if (!r) rates.set(g, r = { turn: rate(TAU / Math.max(Math.abs(g.bend) * g.u, 1e-6)), heave: rate(TAU * 14 * Math.max(g.heave, 0.05) / Math.max(g.u, 1e-6)), hunt: g.hunt ? rate(TAU * g.hunt.reach * 1.52 / g.hunt.u) : 0n, wander: rate(ROUND_S) }); return r; };
/** How far a group has come, in its several rounds. */
export interface Come { turn: number; heave: number; hunt: number; wander: number }
export function comeOf(g: Swarm, t: Moment): Come { const r = ratesOf(g); return { turn: TAU * phase(t, r.turn), heave: TAU * phase(t, r.heave), hunt: g.hunt ? TAU * phase(t, r.hunt) : 0, wander: ROUND_S * phase(t, r.wander) }; }

/** Where the group is `dt` seconds after that, and which way it goes. */
function onTrack(g: Swarm, c: Come, dt: number): [number, number, number, number] {
  const way = Math.sign(g.bend) * (c.turn + Math.abs(g.bend) * g.u * dt), h = g.head + way, r = 1 / g.bend, deep = 14 * Math.max(g.heave, 0.05), s0 = g.since * g.u / deep, s = s0 + c.heave + dt * g.u / deep;
  const at = mod(Math.abs(way) / TAU * 16, 16), k = Math.floor(at), f = at - k, e = f * f * (3 - 2 * f);
  return [g.at[0] + r * (Math.sin(h) - Math.sin(g.head)), g.at[1] - r * (Math.cos(h) - Math.cos(g.head)), g.at[2] + g.heave * (Math.sin(s) - Math.sin(s0)) + g.lift[k]! * (1 - e) + g.lift[(k + 1) % 16]! * e, h];
}
function offTrack(h: NonNullable<Swarm['hunt']>, since: number, c: Come, dt: number): V3 {
  const w = h.u / (h.reach * 1.52), a = w * (since + dt) + h.start + c.hunt, x = h.reach * Math.sin(a), y = h.reach * 0.55 * Math.sin(2 * a); return [x * Math.cos(h.tilt) - y * Math.sin(h.tilt), x * Math.sin(h.tilt) + y * Math.cos(h.tilt), 0.16 * h.reach * Math.sin(a + 0.6)];
}
/** What of a member never changes: its spot, and where its noises begin. */
interface Spot { o: V3; r: number; f: number[]; seed: number }
export function spotOf(g: Swarm, i: number): Spot {
  const h = hash(i, 77, 5, g.seed), f = (k: number) => share(hash(h | 0, k, 3, 9)), n = g.count, r = 0.85 * g.len * Math.cbrt(3 * n / (4 * Math.PI)) * (n > 3 ? 1.25 : 3.6);
  const a = TAU * f(1), z = 2 * f(2) - 1, ro = Math.cbrt(f(3)) * (0.75 + 0.5 * f(4) * f(4)), s = Math.sqrt(1 - z * z), b = (k: number) => 0.6 + 0.9 * share(hash(k, 6, 6, g.seed)), o: V3 = [1.7 * b(1) * r * ro * s * Math.cos(a), b(2) * r * ro * s * Math.sin(a), 0.62 * b(3) * r * ro * z];
  const c = (k: number) => n > 8 ? 0.95 * r * grad2(o[0] / (0.9 * r) + 7 * k, o[1] / (0.9 * r) + 1.7 * o[2] / r, (g.seed ^ k + 40) >>> 0) : 0, d: V3 = [c(1), c(2), 0.8 * c(3)];
  return { o: [o[0] + d[0], o[1] + d[1], o[2] + d[2]], r, f: [5, 6, 7, 8, 9, 10].map(f), seed: g.seed };
}
/** `member` of the maker; `hunt`: its hunter's swarm, which shares its round. */
export function memberAt(g: Swarm, s: Spot, c: Come, hunt: { of: Swarm; come: Come } | undefined, dt: number): V3 {
  const m = onTrack(g, c, dt), t0 = g.since * 0.16, by = (c.wander + dt) * 0.16, w = (q: number, k: number) => 0.84 * g.len * along(t0 + 60 * s.f[q]!, 40 * s.f[q + 1]!, (g.seed ^ k) >>> 0, by, 256);
  const shear = 0.25 * s.r * grad2(s.o[0] / (1.2 * s.r), g.since * 0.05, (g.seed ^ 3) >>> 0, (c.wander + dt) * 0.05, 80), l = [s.o[0] + w(0, 5), s.o[1] + w(2, 7) + shear, s.o[2] + w(4, 9) + 0.4 * shear] as const, q = m[3];
  const p: V3 = [m[0] + l[0] * Math.cos(q) - l[1] * Math.sin(q), m[1] + l[0] * Math.sin(q) + l[1] * Math.cos(q), m[2] + l[2]]; if (!hunt) return p;
  const H = hunt.of.hunt!, hp = (d: number): V3 => { const a = onTrack(g, c, dt + d), b = offTrack(H, hunt.of.since, hunt.come, dt + d); return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }, a = hp(0.18), b0 = hp(0.06), b1 = hp(0.3), v = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]], lv = Math.hypot(...v) || 1;
  const d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]] as const, al = (d[0] * v[0]! + d[1] * v[1]! + d[2] * v[2]!) / lv, e = [0, 1, 2].map(k => d[k]! - al * v[k]! / lv), near = Math.hypot(...e), hole = (0.55 * H.big + 1.6 * g.len) * Math.exp(-((al / ((al > 0 ? 2.2 : 1.3) * H.big)) ** 2)), k = (Math.hypot(near, hole) - near) / (near + 0.045 * hole + 1e-4);
  return [p[0] + k * e[0]!, p[1] + k * e[1]!, p[2] + k * e[2]!];
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Place and axes (forward, left, up) of one of them. */
export interface Pose { p: V3; x: V3; y: V3; z: V3 }
/** `s`: of a member; one that hunts or goes alone has none. */
export function poseOf(g: Swarm, s: Spot | undefined, i: number, c: Come, hunt?: { of: Swarm; come: Come }): Pose {
  const dt = 0.06, at = (d: number): V3 => { if (s) return memberAt(g, s, c, hunt, d); const a = onTrack(g, c, d); if (!g.hunt) return [a[0], a[1], a[2]]; const b = offTrack(g.hunt, g.since, c, d); return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; };
  const a = at(-dt), b = at(dt), p: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], v: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; let up: V3 = [0, 0, 1], d: V3;
  if (g.hunt) { d = unit(v); const q = at(0), w0 = [q[0] - a[0], q[1] - a[1]], w1 = [b[0] - q[0], b[1] - q[1]], lean = Math.max(-0.6, Math.min(0.6, 0.9 * (w0[0]! * w1[1]! - w0[1]! * w1[0]!) / Math.max(w0[0]! * w1[0]! + w0[1]! * w1[1]!, 1e-6) / dt * g.len / Math.max(g.hunt.u + g.u, 0.1))), l = cross([0, 0, 1], d); up = [l[0] * lean, l[1] * lean, 1 + l[2] * lean]; }
  else { const h = onTrack(g, c, 0)[3], e = 0.6 * g.u * dt, w = unit([v[0] + Math.cos(h) * e, v[1] + Math.sin(h) * e, v[2]]); d = unit([w[0], w[1], Math.max(-0.5, Math.min(0.5, w[2]))]); const roll = s ? 0.25 * (share(hash(i, 3, 1, g.seed)) - 0.5) : 0; up = [roll * d[1], -roll * d[0], 1]; }
  // A bell goes by its crown, which looks up and a little ahead.
  if (g.bell) { const z = unit([d[0] * 0.8, d[1] * 0.8, 1 + 0.8 * d[2]]), x = unit(cross(cross(z, d), z)); return { p, x, y: cross(z, x), z }; }
  const n = d[0] * up[0] + d[1] * up[1] + d[2] * up[2], z = unit([up[0] - n * d[0], up[1] - n * d[1], up[2] - n * d[2]]); return { p, x: d, y: cross(z, d), z };
}
/** The turn that takes the axes of `a` to those of `b`, x y z w. */
export function turnTo(a: Pose, b: Pose): [number, number, number, number] {
  const m = (r: number, c: number) => b.x[r]! * a.x[c]! + b.y[r]! * a.y[c]! + b.z[r]! * a.z[c]!, [xx, yy, zz] = [m(0, 0), m(1, 1), m(2, 2)];
  const q: [number, number, number, number] = [Math.sqrt(Math.max(0, 1 + xx - yy - zz)) / 2, Math.sqrt(Math.max(0, 1 - xx + yy - zz)) / 2, Math.sqrt(Math.max(0, 1 - xx - yy + zz)) / 2, Math.sqrt(Math.max(0, 1 + xx + yy + zz)) / 2], k = q.indexOf(Math.max(...q));
  if (k === 3) { q[0] = (m(2, 1) - m(1, 2)) / (4 * q[3]); q[1] = (m(0, 2) - m(2, 0)) / (4 * q[3]); q[2] = (m(1, 0) - m(0, 1)) / (4 * q[3]); }
  else if (k === 0) { q[1] = (m(1, 0) + m(0, 1)) / (4 * q[0]); q[2] = (m(0, 2) + m(2, 0)) / (4 * q[0]); q[3] = (m(2, 1) - m(1, 2)) / (4 * q[0]); }
  else if (k === 1) { q[0] = (m(1, 0) + m(0, 1)) / (4 * q[1]); q[2] = (m(2, 1) + m(1, 2)) / (4 * q[1]); q[3] = (m(0, 2) - m(2, 0)) / (4 * q[1]); }
  else { q[0] = (m(0, 2) + m(2, 0)) / (4 * q[2]); q[1] = (m(2, 1) + m(1, 2)) / (4 * q[2]); q[3] = (m(1, 0) - m(0, 1)) / (4 * q[2]); }
  return q;
}
