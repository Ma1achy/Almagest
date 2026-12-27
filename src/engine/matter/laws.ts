/**
 * What every family is built from, in WGSL and as its twin: a hash, bumps, cells, patches, and how each hands itself over to its mean once
 * it falls under a pixel. A pattern never just stops: its slope goes on as roughness, its shares as their mean.
 * All of it is asked in metres, on the item's own axes, in space; `flat_of` is the one place where a surface is laid flat.
 */
import { NONE, type MaterialRow, type V3 } from '../../core/matter/types';

export const lawsWgsl = /* wgsl */`
// The offline interpreter keeps a product as a double and loses its low bits: tests put an exact one in this place.
fn mm(a: u32, b: u32) -> u32 { return a * b; }
// 24 bits from a place in a grid: whole numbers up to there survive in a 32-bit float too.
fn mh(x: i32, y: i32, z: i32, s: u32) -> u32 {
  var h = mm(bitcast<u32>(x), 0x8da6b343u) + mm(bitcast<u32>(y), 0xd8163841u) + mm(bitcast<u32>(z), 0xcb1ab31fu) + mm(s & 0xffffffu, 0x165667b1u);
  h = mm(h ^ ((h >> 15u) & 0x1ffffu), 0x2c1b3c6du);
  h = mm(h ^ ((h >> 12u) & 0xfffffu), 0x297a2d39u);
  return (h >> 8u) & 0xffffffu;
}
// Number nth of a thing with this hash, 0 to 1.
fn mr(what: u32, nth: i32) -> f32 { return f32(mh(i32(what), nth, 0, 77u)) / 16777216.0; }
// 1: as large as three pixels or more, drawn; 0: under one, gone into its mean.
fn shows(size: f32, fp: f32) -> f32 { return smoothstep(1.0, 3.0, size / max(fp, 1e-9)); }
// Share of a pixel past a border, d its distance in metres.
fn past_line(d: f32, fp: f32) -> f32 { return clamp(d / max(fp, 1e-6) + 0.5, 0.0, 1.0); }
fn lose(rough: f32, slope2: f32) -> f32 { return min(sqrt(rough * rough + slope2), 1.0); }
// Two surfaces side by side: the spread adds as squares.
fn mix_rough(a: f32, b: f32, t: f32) -> f32 { return sqrt(mix(a * a, b * b, t)); }
// The normal of a surface whose height rises by g for each metre.
fn bend(n: vec3f, g: vec3f) -> vec3f { return normalize(n - (g - n * dot(g, n))); }

// The grid of all noise stands askew: a floor or a wall that lay along it would cut it at one height and get more, or less, than its share.
fn askew(p: vec3f) -> vec3f { return vec3f(0.8 * p.y + 0.6 * p.z, -0.8 * p.x + 0.36 * p.y - 0.48 * p.z, -0.6 * p.x - 0.48 * p.y + 0.64 * p.z); }
fn upright(q: vec3f) -> vec3f { return vec3f(-0.8 * q.y - 0.6 * q.z, 0.8 * q.x + 0.36 * q.y - 0.48 * q.z, 0.6 * q.x - 0.48 * q.y + 0.64 * q.z); }
// Smooth noise: slope for each cell (xyz) and value (w), -1 to 1.
fn wave3(at: vec3f, s: u32) -> vec4f {
  let p = askew(at);
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let d = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  let c = vec3i(i);
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) { v[k] = f32(mh(c.x + (k & 1), c.y + ((k >> 1u) & 1), c.z + ((k >> 2u) & 1), s)) / 8388608.0 - 1.0; }
  let x0 = mix(v[0], v[1], u.x);
  let x1 = mix(v[2], v[3], u.x);
  let x2 = mix(v[4], v[5], u.x);
  let x3 = mix(v[6], v[7], u.x);
  let y0 = mix(x0, x1, u.y);
  let y1 = mix(x2, x3, u.y);
  let gx = mix(mix(v[1] - v[0], v[3] - v[2], u.y), mix(v[5] - v[4], v[7] - v[6], u.y), u.z);
  let gy = mix(x1 - x0, x3 - x2, u.z);
  return vec4f(upright(vec3f(gx, gy, y1 - y0) * d), mix(y0, y1, u.z));
}

// A broken or worn face: slope (xyz) and the spread of slope too fine to see (w). high: height of its bumps on a metre, falling as length to the
// 0.8 as on broken rock; big: its longest bump. Five lengths, each 0.3 of the last; one under a pixel costs no reads.
fn bumps(p: vec3f, high: f32, big: f32, fp: f32, s: u32) -> vec4f {
  var sum = vec4f(0.0);
  var l = max(big, 1e-4);
  for (var i = 0u; i < 5u; i++) {
    let steep = high * pow(l, -0.2);
    let f = shows(l, fp);
    if (f > 0.0 && high > 0.0) { sum += vec4f(wave3(p / l + vec3f(f32(i) * 17.3), s + i).xyz * (steep * f), 0.0); }
    sum.w += (1.0 - f * f) * steep * steep * 1.18;
    l *= 0.3;
  }
  return sum;
}

struct Cell { id: u32, edge: f32, to: vec3f, id2: u32, to2: vec3f }   // of the nearest middle: its number, how far its border is, the way to it (of cells3 on the askew grid); id2, to2: the next nearest; in cells
fn cells2(p: vec2f, s: u32) -> Cell {
  let i = floor(p);
  var a = vec3f(9.0);
  var b = vec3f(9.0);
  var da = 99.0;
  var db = 99.0;
  var id = 0u;
  var other = 0u;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let h = mh(i32(i.x) + x, i32(i.y) + y, 0, s);
    let to = vec3f(i + vec2f(f32(x), f32(y)) + 0.1 + 0.8 * vec2f(f32(h & 4095u), f32((h >> 12u) & 4095u)) / 4096.0 - p, 0.0);
    let d = dot(to, to);
    if (d < da) { db = da; b = a; other = id; da = d; a = to; id = h; } else if (d < db) { db = d; b = to; other = h; }
  } }
  return Cell(id, 0.5 * (db - da) / max(length(b - a), 1e-4), a, other, b);
}
// Eight middles, each within 0.3 of the centre of its cell.
fn cells3(at: vec3f, s: u32) -> Cell {
  let p = askew(at);
  let i = floor(p - 0.5);
  var a = vec3f(9.0);
  var b = vec3f(9.0);
  var da = 99.0;
  var db = 99.0;
  var id = 0u;
  var other = 0u;
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1u) & 1), f32((k >> 2u) & 1));
    let h = mh(i32(i.x + o.x), i32(i.y + o.y), i32(i.z + o.z), s);
    let to = i + o + 0.2 + 0.6 * vec3f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u)) / 255.0 - p;
    let d = dot(to, to);
    if (d < da) { db = da; b = a; other = id; da = d; a = to; id = h; } else if (d < db) { db = d; b = to; other = h; }
  }
  return Cell(id, 0.5 * (db - da) / max(length(b - a), 1e-4), a, other, b);
}

// Patches that cover \`share\` of a thing, about \`size\` across, with ragged borders; how much of this pixel they cover.
fn patches(p: vec3f, size: f32, share: f32, fp: f32, s: u32) -> f32 { return patches_of(p, size, share, 0.03, fp, s).w; }
// soft: how wide their border is, 0.03 for a broken edge, 0.3 for a cloud. xyz: the way in at the border, as long as 1 on it and 0 elsewhere.
fn patches_of(p: vec3f, size: f32, share: f32, soft: f32, fp: f32, s: u32) -> vec4f {
  let q = clamp(share, 0.0, 1.0);
  let f = shows(size, fp);
  if (q < 0.004 || q > 0.996 || f <= 0.0) { return vec4f(0.0, 0.0, 0.0, q); }
  let l = max(size, 1e-5);
  let v = 0.62 * wave3(p / l, s) + vec4f(0.837, 0.837, 0.837, 0.27) * wave3(p * (3.1 / l), s + 1u) + vec4f(1.067, 1.067, 1.067, 0.11) * wave3(p * (9.7 / l), s + 2u);
  let t = 0.172 * log((1.0 - q) / q);
  let w = soft + 0.6 * fp / l;
  let c = smoothstep(t - w, t + w, v.w);
  return vec4f(v.xyz * (4.0 * c * (1.0 - c) * f * (0.03 / w) / max(length(v.xyz), 1e-4)), mix(q, c, f));
}

// A face laid flat along the axis it looks along most: level faces by x and y, walls by their level way and z. Courses lie level.
struct Flat { q: vec2f, u: vec3f, v: vec3f }
fn flat_of(p: vec3f, n: vec3f) -> Flat {
  let a = abs(n);
  if (a.z >= max(a.x, a.y)) { return Flat(p.xy, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0)); }
  if (a.x > a.y) { return Flat(p.yz, vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0)); }
  return Flat(p.xz, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0));
}

// Which of the first k substances a piece is made of; all of it one, or their mean as pieces fall under a pixel (f: 1 to 0).
fn one_of(share: vec4f, k: u32, x: f32, f: f32) -> vec4f {
  var w = vec4f(0.0);
  var all = 0.0;
  for (var i = 0u; i < k; i++) { w[i] = share[i]; all += share[i]; }
  if (all <= 0.0) { return vec4f(1.0, 0.0, 0.0, 0.0); }
  w /= all;
  var one = vec4f(0.0);
  var past = 0.0;
  var found = k - 1u;
  for (var i = 0u; i < k - 1u; i++) { past += w[i]; if (x < past) { found = i; break; } }
  if (w[found] <= 0.0) { found = 0u; }
  one[found] = 1.0;
  return mix(w, one, f);
}
// Substance i of a material alone, or the first when a material leaves it out.
fn slot(r: MaterialRow, i: u32) -> vec4f {
  var w = vec4f(0.0);
  w[select(i, 0u, r.sub[i] == NO_ROW)] = 1.0;
  return w;
}
// Share of a pixel taken by a line, d metres from its middle: the exact mean, however thin the line.
fn line_of(d: f32, wide: f32, fp: f32) -> f32 {
  let w = max(fp, 1e-6);
  return clamp((0.5 * (wide + w) - d) / w, 0.0, min(1.0, wide / w));
}
`;

export type V4 = [number, number, number, number];
const F = Math.floor, I = Math.imul;
export const sat = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const unit = (a: V3): V3 => mul(a, 1 / Math.hypot(...a));
export const mix4 = (a: V4, b: V4, t: number) => a.map((x, i) => mix(x, b[i]!, t)) as V4;

export function mh(x: number, y: number, z: number, s: number): number {
  let h = I(x, 0x8da6b343) + I(y, 0xd8163841) + I(z, 0xcb1ab31f) + I(s & 0xffffff, 0x165667b1) | 0;
  h = I(h ^ h >>> 15, 0x2c1b3c6d); h = I(h ^ h >>> 12, 0x297a2d39);
  return h >>> 8;
}
export const mr = (h: number, k: number) => mh(h, k, 0, 77) / 16777216;
export const seen = (size: number, fp: number) => ease(1, 3, size / Math.max(fp, 1e-9));
export const pastLine = (d: number, fp: number) => sat(d / Math.max(fp, 1e-6) + 0.5);
export const lose = (rough: number, slope2: number) => Math.min(Math.sqrt(rough * rough + slope2), 1);
export const mixRough = (a: number, b: number, t: number) => Math.sqrt(mix(a * a, b * b, t));
export const bend = (n: V3, g: V3): V3 => { const d = dot(g, n); return unit([n[0] - g[0] + n[0] * d, n[1] - g[1] + n[1] * d, n[2] - g[2] + n[2] * d]); };

const askew = (p: V3): V3 => [0.8 * p[1] + 0.6 * p[2], -0.8 * p[0] + 0.36 * p[1] - 0.48 * p[2], -0.6 * p[0] - 0.48 * p[1] + 0.64 * p[2]];
const upright = (q: V3): V3 => [-0.8 * q[1] - 0.6 * q[2], 0.8 * q[0] + 0.36 * q[1] - 0.48 * q[2], 0.6 * q[0] - 0.48 * q[1] + 0.64 * q[2]];
export function wave3(at: V3, s: number): V4 {
  const p = askew(at);
  const i = p.map(F), f = p.map((x, k) => x - i[k]!), u = f.map(t => t * t * t * (t * (t * 6 - 15) + 10)), d = f.map(t => 30 * t * t * (t - 1) * (t - 1));
  const v = [0, 1, 2, 3, 4, 5, 6, 7].map(k => mh(i[0]! + (k & 1), i[1]! + (k >> 1 & 1), i[2]! + (k >> 2 & 1), s) / 8388608 - 1);
  const [x0, x1, x2, x3] = [0, 2, 4, 6].map(k => mix(v[k]!, v[k + 1]!, u[0]!)) as V4, y0 = mix(x0, x1, u[1]!), y1 = mix(x2, x3, u[1]!);
  const gx = mix(mix(v[1]! - v[0]!, v[3]! - v[2]!, u[1]!), mix(v[5]! - v[4]!, v[7]! - v[6]!, u[1]!), u[2]!);
  return [...upright([gx * d[0]!, mix(x1 - x0, x3 - x2, u[2]!) * d[1]!, (y1 - y0) * d[2]!]), mix(y0, y1, u[2]!)];
}
/** Mean square slope of wave3 within a plane, per cell squared (measured: tests/unit/engine/matter/families.test.ts). */
export const WAVE_SLOPE2 = 1.18;
export function bumps(p: V3, high: number, big: number, fp: number, s: number): V4 {
  const out: V4 = [0, 0, 0, 0];
  for (let i = 0, l = Math.max(big, 1e-4); i < 5; i++, l *= 0.3) {
    const steep = high * l ** -0.2, f = seen(l, fp);
    if (f > 0 && high > 0) { const w = wave3(p.map(x => x / l + i * 17.3) as unknown as V3, s + i); for (let k = 0; k < 3; k++) out[k]! += w[k]! * steep * f; }
    out[3] += (1 - f * f) * steep * steep * WAVE_SLOPE2;
  }
  return out;
}

export interface Cell { id: number; edge: number; to: V3; id2: number; to2: V3 }
function nearest(all: { id: number; to: V3 }[]): Cell {
  let a: V3 = [9, 9, 9], b: V3 = a, da = 99, db = 99, id = 0, id2 = 0;
  for (const c of all) { const d = dot(c.to, c.to); if (d < da) { db = da; b = a; id2 = id; da = d; a = c.to; id = c.id; } else if (d < db) { db = d; b = c.to; id2 = c.id; } }
  return { id, edge: 0.5 * (db - da) / Math.max(Math.hypot(...add(b, a, -1)), 1e-4), to: a, id2, to2: b };
}
export function cells2(x: number, y: number, s: number): Cell {
  const ix = F(x), iy = F(y), all: { id: number; to: V3 }[] = [];
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const h = mh(ix + a, iy + b, 0, s); all.push({ id: h, to: [ix + a + 0.1 + 0.8 * (h & 4095) / 4096 - x, iy + b + 0.1 + 0.8 * (h >> 12 & 4095) / 4096 - y, 0] }); }
  return nearest(all);
}
export function cells3(at: V3, s: number): Cell {
  const p = askew(at), i = p.map(x => F(x - 0.5)), all: { id: number; to: V3 }[] = [];
  for (let k = 0; k < 8; k++) {
    const o = [k & 1, k >> 1 & 1, k >> 2 & 1], h = mh(i[0]! + o[0]!, i[1]! + o[1]!, i[2]! + o[2]!, s);
    all.push({ id: h, to: [0, 1, 2].map(c => i[c]! + o[c]! + 0.2 + 0.6 * (h >> 8 * c & 255) / 255 - p[c]!) as unknown as V3 });
  }
  return nearest(all);
}
/** Spread of the patch noise as a logistic law has it: threshold = this x ln((1 - share) / share). Measured in the tests. */
export const PATCH_SPREAD = 0.172;
export const patches = (p: V3, size: number, share: number, fp: number, s: number): number => patchesOf(p, size, share, 0.03, fp, s)[3];
export function patchesOf(p: V3, size: number, share: number, soft: number, fp: number, s: number): V4 {
  const q = sat(share), f = seen(size, fp), l = Math.max(size, 1e-5);
  if (q < 0.004 || q > 0.996 || f <= 0) return [0, 0, 0, q];
  const a = wave3(mul(p, 1 / l), s), b = wave3(mul(p, 3.1 / l), s + 1), d = wave3(mul(p, 9.7 / l), s + 2), g = [0, 1, 2].map(i => 0.62 * a[i]! + 0.837 * b[i]! + 1.067 * d[i]!) as unknown as V3;
  const v = 0.62 * a[3] + 0.27 * b[3] + 0.11 * d[3], t = PATCH_SPREAD * Math.log((1 - q) / q), w = soft + 0.6 * fp / l, c = ease(t - w, t + w, v);
  return [...mul(g, 4 * c * (1 - c) * f * (0.03 / w) / Math.max(Math.hypot(...g), 1e-4)), mix(q, c, f)];
}
export interface Flat { q: [number, number]; u: V3; v: V3 }
export function flatOf(p: V3, n: V3): Flat {
  const [x, y, z] = n.map(Math.abs) as unknown as [number, number, number];
  if (z >= Math.max(x, y)) return { q: [p[0], p[1]], u: [1, 0, 0], v: [0, 1, 0] };
  return x > y ? { q: [p[1], p[2]], u: [0, 1, 0], v: [0, 0, 1] } : { q: [p[0], p[2]], u: [1, 0, 0], v: [0, 0, 1] };
}
export function oneOf(share: readonly number[], k: number, x: number, f: number): V4 {
  const all = share.slice(0, k).reduce((a, b) => a + b, 0), w = [0, 1, 2, 3].map(i => i < k && all > 0 ? share[i]! / all : 0) as V4;
  if (!(all > 0)) return [1, 0, 0, 0];
  let i = 0;
  for (let past = 0; i < k - 1; i++) { past += w[i]!; if (x < past) break; }
  if (w[i]! <= 0) i = 0;
  return mix4(w, [0, 1, 2, 3].map(j => +(j === i)) as V4, f);
}
/** Start of a twin: the bare material, whose shares a family then works out anew. */
export { matterOf } from './base';
/** Share of a pixel taken by a line `wide` metres across, d metres from its middle: the exact mean, however thin the line. */
export const lineOf = (d: number, wide: number, fp: number) => { const w = Math.max(fp, 1e-6); return Math.min(Math.max((0.5 * (wide + w) - d) / w, 0), Math.min(1, wide / w)); };
/** Substance slot i, or the first when a material leaves it out. */
export const slot = (r: MaterialRow, i: number): V4 => [0, 1, 2, 3].map(j => +(j === (r.sub[i] === NONE ? 0 : i))) as V4;
export const own = (r: MaterialRow, i: number) => r.own[i] ?? 0;
export const sum4 = (a: V4, b: V4, k: number): V4 => a.map((x, i) => x + k * b[i]!) as V4;
