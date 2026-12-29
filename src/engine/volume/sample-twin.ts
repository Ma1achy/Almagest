/**
 * CPU twin of VolumeSampler v1 (vt-sample.wgsl, vt-traverse.wgsl): the same
 * functions with the same arithmetic, so Node tests, Milky Way calibration
 * taps and ISM tools read the tree without a device. The tree is a plain
 * snapshot of the GPU buffers (node, system, prim, table words) plus CPU
 * atlases filled by the TypeScript twins of the fill kernels (never read
 * back from the GPU), with the same f16 rounding.
 *
 * Atlas reads emulate hardware trilinear filtering with clamp-to-edge. The
 * GPU filters with reduced weight precision, so GPU-vs-twin parity is held
 * at the filter's precision (tests/unit/vt-sample-twin.test.ts states it);
 * the interpreter parity (same atlas function) is exact to f32.
 */
import { CLIPMAP_CELL } from '../config';
import { dustPoint, type DustFieldParams, type ShearFn } from '../../makers/galaxy/physics/dust/field';
import { GAMER_DEFAULTS, gamerPhi, gamerSum, type GamerParams, type GamerSample } from '../../makers/galaxy/physics/dust/gamer';
import { VT_INTERIOR, VT_LEVEL_BIAS } from '../../universe/lattice';
import {
  VT_EMPTY, VT_FLAT, VT_NO_PARENT, VT_NO_SLOT, VT_NODE_WORDS, VT_PRIM_FLOATS, VT_RESIDENT, VT_SLOT_MASK,
  VT_GAS_TABLE, VT_MAX_COMP, VT_SYSTEM_FLOATS, VtNodeWord, VtPartRows, VtPrimKind, VtSysRow, VtSystemFloat,
} from './layout';
import { GasParams } from '../../makers/galaxy/physics/dust/gas-rows';

export type V3 = [number, number, number];
export type V4 = [number, number, number, number];
export const VT_NONE = 0xffffffff;
export const VT_DUST = 1, VT_STAR = 2, VT_NEB = 4, VT_GAMER = 16;
export const VT_MAX_OVERLAP = 4;

export interface VtTwinAtlas { dims: V3; data: Float32Array }
export interface VtTwinTree {
  systems: Float32Array;      // VT_SYSTEM_FLOATS per system (u32/i32 fields bit-cast)
  nodes: Uint32Array;         // VT_NODE_WORDS per node
  prims: Float32Array;        // VT_PRIM_FLOATS per prim (kind_flags bit-cast)
  tables: Float32Array;       // vec4 rows
  frame: { pix: V4; systems: number };
  atlas: { c0: VtTwinAtlas; c1: VtTwinAtlas; c2: VtTwinAtlas };
  /** GAMER parameters per system (default: GAMER_DEFAULTS with the table's alpha and decay). */
  gamer?: GamerParams[];
  /**
   * Gas maps (binding t_gas): texel (layer, mip, i radial, j azimuth) -> rgba. Array layer 2k
   * holds gas layer k's columns, 2k + 1 its aux. `levels` = the mip count.
   */
  gas: { levels: number; texel(layer: number, lod: number, i: number, j: number): V4 };
  /** Dust IR band table (binding 21; dust-ir.ts dustIrTable). */
  dustIr?: Float32Array;
}
export interface VtStats { contentMiss: number; overlapDrop: number; spans: number; samples: number }
export const vtStats = (): VtStats => ({ contentMiss: 0, overlapDrop: 0, spans: 0, samples: 0 });

export interface VtRay { o: V3; d: V3; t0: number; t1: number; fp0: number; fpRate: number; jitter: number }
export interface VtCursor {
  ray: VtRay; t: number; nInst: number; reach: number;
  inst: number[]; tIn: number[]; tOut: number[]; node: number[]; tExit: number[];
}
export interface VtSpan {
  t0: number; t1: number; n: number; sys: number[]; node: number[];
  kappaMax: number; kappaMin: number; emisMax: number; stepDust: number; stepStar: number; level: number;
  prims: [number, number];
}
export interface VtPhys {
  p: V3; sys: number; kappa: V4; kappaClumped: number; kappaHalo: number; s2: number; phi: [number, number];
  mass: number[]; mh: V4; neb: V4;
}
/** prim: index into the prim buffer (a shell's ionisation state reaches neb_weight). */
export interface VtPrimHit { t: number; tauV: number; jRec: number; kind: number; prim: number }

const f32 = Math.fround;
const u32v = new Uint32Array(1), f32v = new Float32Array(u32v.buffer);
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function f16Unpack(w: number): [number, number] {
  const h = (v: number) => {
    const s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 31, m = v & 1023;
    if (e === 0) return s * m * 2 ** -24;
    if (e === 31) return m ? NaN : s * Infinity;
    return s * (1 + m / 1024) * 2 ** (e - 15);
  };
  return [h(w & 0xffff), h(w >>> 16)];
}

// ------------------------------------------------------------ traversal (vt-traverse.wgsl)
/** vt-sample.wgsl VT_CALM. */
export const VT_CALM = 0;

export class VtTwin {
  stats = vtStats();
  private loaded = -1;
  private field: DustFieldParams | null = null;
  private gamer: GamerParams = GAMER_DEFAULTS;
  private shear: ShearFn = () => [0, 0];
  private sysRow = 0;
  private readonly sysU32: Uint32Array;
  private readonly sysI32: Int32Array;
  private readonly primU32: Uint32Array;
  constructor(readonly tree: VtTwinTree) {
    const v = <T>(C: new (b: ArrayBufferLike, o: number, n: number) => T, a: Float32Array) => new C(a.buffer, a.byteOffset, a.length);
    this.sysU32 = v(Uint32Array, tree.systems);
    this.sysI32 = v(Int32Array, tree.systems);
    this.primU32 = v(Uint32Array, tree.prims);
  }

  // Integer fields through integer views of the same buffer (never via a float number: NaN payloads are not kept).
  private sysF(s: number, o: number) { return this.tree.systems[s * VT_SYSTEM_FLOATS + o]!; }
  private sysU(s: number, o: number) { return this.sysU32[s * VT_SYSTEM_FLOATS + o]!; }
  private sysI(s: number, o: number) { return this.sysI32[s * VT_SYSTEM_FLOATS + o]!; }
  private nodeW(n: number, w: number) { return this.tree.nodes[n * VT_NODE_WORDS + w]!; }
  /** vt_halo_profile: the halo's vertical profile about its plane (system row `halo`). */
  haloProfile(pl: V3): number {
    const r = this.row(this.sysRow + VtSysRow.halo);
    return r[2] > 0 ? Math.exp(-Math.abs(pl[2] - r[1]) / Math.max(r[2], 1e-6)) : 1;
  }

  /** vt_halo_inside: the halo ellipsoid (row `halo`: x in-plane semi-axis, y centre z, w vertical semi-axis). */
  haloInside(pl: V3): number {
    const r = this.row(this.sysRow + VtSysRow.halo);
    if (r[0] <= 0) return 1;
    const q = [pl[0] / r[0], pl[1] / r[0], (pl[2] - r[1]) / Math.max(Math.abs(r[3]), 1e-6)], s = q[0]! * q[0]! + q[1]! * q[1]! + q[2]! * q[2]!;
    return s >= 1 ? 0 : r[3] < 0 ? 1 : 1 - s ** 3;
  }
  /** vt_halo_fade: its mean over a part of a chord. */
  haloFade(d: V3, chord: readonly [number, number], ta: number, tb: number): number {
    const r = this.row(this.sysRow + VtSysRow.halo);
    if (r[0] <= 0 || r[3] < 0) return 1;
    const half = Math.max(0.5 * (chord[1] - chord[0]), 1e-30), deep = Math.min(((d[0] / r[0]) ** 2 + (d[1] / r[0]) ** 2 + (d[2] / Math.max(r[3], 1e-6)) ** 2) * half * half, 1);
    const mid = (0.5 * (ta + tb) - 0.5 * (chord[0] + chord[1])) / half;
    return [[-0.8611363116, 0.1739274226], [-0.3399810436, 0.3260725774], [0.3399810436, 0.3260725774], [0.8611363116, 0.1739274226]]
      .reduce((sum, [x, w]) => sum + w! * (1 - clamp(1 - deep * (1 - (mid + 0.5 * (tb - ta) / half * x!) ** 2), 0, 1) ** 3), 0);
  }
  /** vt_halo_chord: [a, b] of o + d t inside the halo ellipsoid. */
  haloChord(o: V3, d: V3): [number, number] {
    const r = this.row(this.sysRow + VtSysRow.halo);
    if (r[0] <= 0) return [-1e30, 1e30];
    const s = [1 / r[0], 1 / r[0], 1 / Math.max(Math.abs(r[3]), 1e-6)];
    const ro = [o[0] * s[0]!, o[1] * s[1]!, (o[2] - r[1]) * s[2]!], rd = [d[0] * s[0]!, d[1] * s[1]!, d[2] * s[2]!];
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const aa = Math.max(dot(rd, rd), 1e-30), bb = dot(ro, rd), disc = bb * bb - aa * (dot(ro, ro) - 1);
    if (disc <= 0) return [1, 0];
    const root = Math.sqrt(disc);
    return [(-bb - root) / aa, (-bb + root) / aa];
  }

  private row(r: number): V4 { const t = this.tree.tables; return [t[4 * r]!, t[4 * r + 1]!, t[4 * r + 2]!, t[4 * r + 3]!]; }

  level(n: number) { return (this.nodeW(n, VtNodeWord.levelParent) & 0xff) - VT_LEVEL_BIAS; }
  parent(n: number) { return this.nodeW(n, VtNodeWord.levelParent) >>> 8; }
  cell(n: number): V3 { return [this.nodeW(n, 0) | 0, this.nodeW(n, 1) | 0, this.nodeW(n, 2) | 0]; }
  static edge(level: number) { return f32(CLIPMAP_CELL) * 2 ** (1 - level); }
  boxLo(n: number): V3 { const e = VtTwin.edge(this.level(n)); return this.cell(n).map(c => c * e) as V3; }

  /** mat4x3f * vec4: column-major, columns padded to 4 floats. */
  private xform(s: number, base: number, p: V3, w: number): V3 {
    const m = (c: number, r: number) => this.sysF(s, base + 4 * c + r);
    return [0, 1, 2].map(r => m(0, r) * p[0] + m(1, r) * p[1] + m(2, r) * p[2] + m(3, r) * w) as V3;
  }
  toLocal(s: number, p: V3) { return this.xform(s, VtSystemFloat.localFromView, p, 1); }
  dirToLocal(s: number, d: V3) { return this.xform(s, VtSystemFloat.localFromView, d, 0); }
  dirToView(s: number, d: V3) { return this.xform(s, VtSystemFloat.viewFromLocal, d, 0); }
  localPerWorld(s: number) { const b = VtSystemFloat.localFromView; return Math.hypot(this.sysF(s, b), this.sysF(s, b + 1), this.sysF(s, b + 2)); }
  maxLevel(s: number) { return (this.sysU(s, VtSystemFloat.tables + 3) & 0xff) - VT_LEVEL_BIAS; }
  rootLevel(s: number) { return this.sysI(s, VtSystemFloat.rootLo + 3); }

  vtLevel(fp: number, s: number) {
    const root = this.rootLevel(s);
    const l = root + Math.log2(VtTwin.edge(root) / (VT_INTERIOR * Math.max(fp, 1e-30)));
    return clamp(l, root, this.maxLevel(s));
  }
  contains(n: number, p: V3) {
    const e = VtTwin.edge(this.level(n)), lo = this.boxLo(n);
    return p.every((x, i) => x >= lo[i]! && x < lo[i]! + e);
  }
  rootNode(s: number, p: V3) {
    const e = VtTwin.edge(this.rootLevel(s));
    const c = [0, 1, 2].map(i => Math.floor(p[i]! / e) - this.sysI(s, VtSystemFloat.rootLo + i));
    const dims = [1, 2, 3].map(i => this.sysU(s, VtSystemFloat.root + i));
    if (c.some((x, i) => x < 0 || x >= dims[i]!)) return VT_NONE;
    return this.sysU(s, VtSystemFloat.root) + c[0]! + dims[0]! * (c[1]! + dims[1]! * c[2]!);
  }
  locate(s: number, start: number, p: V3, level: number) {
    let n = start;
    while (n !== VT_NONE && (!this.contains(n, p) || this.level(n) > level)) {
      const up = this.parent(n);
      n = up === VT_NO_PARENT ? VT_NONE : up;
    }
    if (n === VT_NONE) n = this.rootNode(s, p);
    if (n === VT_NONE) return VT_NONE;
    for (let i = 0; i < 24; i++) {
      const l = this.level(n), child = this.nodeW(n, VtNodeWord.child);
      if (child === 0 || l >= level) break;
      const lo = this.boxLo(n), h = 0.5 * VtTwin.edge(l);
      n = child + (p[0] >= lo[0] + h ? 1 : 0) + 2 * (p[1] >= lo[1] + h ? 1 : 0) + 4 * (p[2] >= lo[2] + h ? 1 : 0);
    }
    return n;
  }
  exit(n: number, o: V3, d: V3) {
    const e = VtTwin.edge(this.level(n)), lo = this.boxLo(n);
    let t = Infinity;
    for (let i = 0; i < 3; i++) {
      const di = d[i]!;
      if (Math.abs(di) < 1e-30) continue;
      t = Math.min(t, ((di > 0 ? lo[i]! + e : lo[i]!) - o[i]!) / di);
    }
    return t;
  }
  /** vt_enter: the node the walk goes on in from tq, and where the ray leaves it. */
  enter(s: number, start: number, o: V3, d: V3, tq: number, level: number): [number, number] {
    let p = o.map((x, i) => x + d[i]! * tq) as V3, n = this.locate(s, start, p, level), leave = tq;
    for (let i = 0; i < 6 && n !== VT_NONE; i++) {
      const e = VtTwin.edge(this.level(n)), lo = this.boxLo(n), t = d.map((x, a) => Math.abs(x) < 1e-30 ? 1e30 : ((x > 0 ? lo[a]! + e : lo[a]!) - o[a]!) / x), near = tq + 1e-3 * e / Math.max(Math.hypot(...d), 1e-30);
      leave = Math.min(...t); if (leave > near) break;
      p = p.map((x, a) => t[a]! > near ? x : d[a]! > 0 ? lo[a]! + e + (Math.abs(lo[a]!) + e) * 5e-7 : lo[a]! - (Math.abs(lo[a]!) + e) * 5e-7) as V3;
      n = this.locate(s, n, p, level);
    }
    return [n, leave];
  }
  slab(s: number, o: V3, d: V3): [number, number] {
    const ol = this.toLocal(s, o), dl = this.dirToLocal(s, d);
    let a = -Infinity, b = Infinity;
    for (let i = 0; i < 3; i++) {
      const di = Math.abs(dl[i]!) < 1e-30 ? 1e-30 : dl[i]!;
      const ta = (this.sysF(s, VtSystemFloat.aabbLo + i) - ol[i]!) / di, tb = (this.sysF(s, VtSystemFloat.aabbHi + i) - ol[i]!) / di;
      a = Math.max(a, Math.min(ta, tb)); b = Math.min(b, Math.max(ta, tb));
    }
    return [a, b];
  }

  // ---------------------------------------------------------- per-system GAMER host
  private load(s: number) {
    if (s === this.loaded) return;
    this.loaded = s;
    const r = this.sysU(s, VtSystemFloat.tables);
    this.sysRow = r;
    const [r0, r1, r2, r7] = [this.row(r + VtSysRow.fieldScale), this.row(r + VtSysRow.fieldShape), this.row(r + VtSysRow.fieldPhase), this.row(r + VtSysRow.fieldGamer)];
    this.field = { topPeriod: r0[0], ratio: r0[1], shear: r0[2], vertical: r0[3], strength: r1[0], core: r1[1],
      regime: 1, phase: [r2[0], r2[1], r2[2]], drive: [r1[2], r1[3]], flat: r2[3] > .5 };
    this.gamer = this.tree.gamer?.[s] ?? { ...GAMER_DEFAULTS, alpha: r7[0], decay: r7[2] };
    const cfg = this.row(r + VtSysRow.misc);
    const node = (i: number) => this.row(r + VtSysRow.shear + (i >> 2))[i & 3]!;
    this.shear = (rad: number) => {
      const u = clamp(15 * Math.sqrt(rad / Math.max(cfg[1], 1e-6)), 0, 15);
      const i = Math.min(Math.floor(u), 14), a = node(i), b = node(i + 1);
      return [cfg[0] * mix(a, b, u - i), 0.5 * u * Math.abs(b - a)];
    };
  }
  /** vt_cloud_places: the pattern at one place that stands for the whole path through a cloud (each = 0), or the mean of three. */
  private cloudPlaces(pl: V3, along: V3, z: number, fp: [number, number], each: 0 | 1): number {
    this.field!.depth = 1.2247449 * Math.hypot(...along) * (3 - 2 * each);
    let sum = 0;
    for (let i = -each; i <= each; i++) {
      const p = pl.map((x, k) => x + i * 1.2247449 * along[k]!) as V3, pair = this.dustPair(dustPoint(p, p[2] - z), fp);
      sum += pair[0] / Math.max(pair[1], 1e-3);
    }
    return sum / (1 + 2 * each);
  }
  /** vt_cloud_detail: structure of a cloud's column over its smooth mean tau_V; none in the faintest, one read in the thin, three in the thick. */
  cloudDetail(pl: V3, along: V3, z: number, fp: [number, number], mean: number, threads = 0): number {
    if (threads > .5) { const pair = this.dustPair(dustPoint(pl, pl[2]), fp); return pair[0] / Math.max(pair[1], 1e-3); }
    const faint = 5e-3, least = .03;  // VT_CLOUD_FAINT, VT_CLOUD_THICK
    if (mean <= faint) return 1;
    const step = (a: number, b: number) => { const t = clamp((mean - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const shear = this.field!.shear, thick = step(least, 1.5 * least);
    this.field!.shear = shear * .4;  // VT_CLOUD_SHEAR
    const detail = (thick < 1 ? (1 - thick) * this.cloudPlaces(pl, along, z, fp, 0) : 0) + (thick > 0 ? thick * this.cloudPlaces(pl, along, z, fp, 1) : 0);
    this.field!.shear = shear;
    this.field!.depth = 0;
    return mix(1, detail, step(faint, 2 * faint));
  }
  /** dust_pair: GAMER filtered at two footprints (local units); all bands, then the first alone. */
  dustPair(pl: V3, fp: [number, number]): V4 {
    const p = this.field!;
    if (!(p.strength > 0)) return [1, 1, 1, 1];
    const [a, b] = fp.map(x => gamerSum(p, this.gamer, pl, x, this.shear)) as [GamerSample[], GamerSample[]];
    return [gamerPhi(a, this.gamer, p.ratio), gamerPhi(b, this.gamer, p.ratio), gamerPhi(a[0]!, this.gamer, p.ratio), gamerPhi(b[0]!, this.gamer, p.ratio)];
  }

  // ---------------------------------------------------------- reconstruction kernels
  /** vt_solar_layer: per-phase density of the solar layer's share at local z. */
  static solarLayer(c: { blend: number; sol: V4; plane: number; h: V3 }, z: number, hw: number): V4 {
    const d = z - c.plane, h = c.h.map(v => Math.max(v, 1e-6));  // a cavity without a layer has zero rows
    return [c.blend * c.sol[0] * VtTwin.sech2(d, h[0]!), c.blend * c.sol[1] * VtTwin.sech2(d, h[1]!),
      c.blend * c.sol[2] * VtTwin.sech2(d, h[2]!), c.blend * c.sol[3] * VtTwin.expp(d, Math.max(hw, 1e-6))];
  }
  static sech2(d: number, h: number) { const rate = 1.813799364 / h, e = Math.exp(-Math.abs(d) * rate); return rate * e / ((1 + e) * (1 + e)); }
  static gauss(d: number, h: number) { return Math.exp(-0.5 * (d / h) ** 2) / (2.506628275 * h); }
  static expp(d: number, h: number) { return Math.exp(-Math.abs(d) / h) / (2 * h); }
  static sech2Cdf(d: number, h: number) { return 0.5 * Math.tanh(clamp(0.906899682 * d / h, -20, 20)); }
  static erf(x: number) {
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x >= 0 ? y : -y;
  }
  static gaussCdf(d: number, h: number) { return 0.5 * VtTwin.erf(d / (1.414213562 * h)); }
  static expCdf(d: number, h: number) { return 0.5 * Math.sign(d) * (1 - Math.exp(-Math.abs(d) / h)); }
  static sech2CdfDiff(da: number, db: number, h: number) {
    const a = clamp(0.906899682 * da / h, -20, 20), b = clamp(0.906899682 * db / h, -20, 20);
    return (Math.exp(b - a) - Math.exp(a - b)) / ((Math.exp(a) + Math.exp(-a)) * (Math.exp(b) + Math.exp(-b)));
  }
  static expCdfDiff(da: number, db: number, h: number) {
    return da * db > 0 ? 0.5 * Math.sign(da) * (Math.exp(-Math.abs(da) / h) - Math.exp(-Math.abs(db) / h)) : VtTwin.expCdf(db, h) - VtTwin.expCdf(da, h);
  }

  private gasRow(u: number, k: number): V4 {
    const x = clamp(u * 64 - 0.5, 0, 63), i = Math.min(Math.floor(x), 62), r = this.sysRow + VtSysRow.heights;
    const a = this.row(r + 2 * i + k), b = this.row(r + 2 * (i + 1) + k);
    return a.map((v, c) => mix(v, b[c]!, x - i)) as V4;
  }
  // ---------------------------------------------------------- gas maps (vt_gas_direct)
  private gasBilinear(layer: number, lod: number, n: [number, number], u: number, v: number): V4 {
    const x = clamp(u * n[0] - 0.5, 0, n[0] - 1), y = v * n[1] - 0.5;
    const i = Math.min(Math.floor(x), Math.max(n[0] - 2, 0)), jf = Math.floor(y), fx = x - i, fy = y - jf;
    const j0 = ((jf % n[1]) + n[1]) % n[1], j1 = (j0 + 1) % n[1], i1 = Math.min(i + 1, n[0] - 1);
    const t = (a: number, b: number) => this.tree.gas.texel(layer, lod, a, b);
    const m = (p: V4, q: V4, f: number) => p.map((v, c) => mix(v, q[c]!, f)) as V4;
    return m(m(t(i, j0), t(i, j1), fy), m(t(i1, j0), t(i1, j1), fy), fx);
  }
  private gasBlockRow(gb: number, u: number, k: number): V4 {
    const x = clamp(u * VT_GAS_TABLE - 0.5, 0, VT_GAS_TABLE - 1), i = Math.min(Math.floor(x), VT_GAS_TABLE - 2);
    const a = this.row(gb + GasParams.at.profile + 2 * i + k), b = this.row(gb + GasParams.at.profile + 2 * (i + 1) + k);
    return a.map((v, c) => mix(v, b[c]!, x - i)) as V4;
  }
  /** vt_gas_direct: amplitudes per phase, clumped H2 and d at local pl, footprint fpl (local). */
  gasDirect(sys: number, pl: V3, fpl: number): { a: V4; clumped: number; d: number; young: number; dig: number } {
    const g = { a: [0, 0, 0, 0] as V4, clumped: 0, d: 0, young: 0, dig: 0 };
    const r0 = this.sysU(sys, VtSystemFloat.tables) + VtSysRow.comp;
    const tu = new Uint32Array(this.tree.tables.buffer, this.tree.tables.byteOffset, this.tree.tables.length);
    const nc = Math.min(tu[4 * r0 + VtPartRows.float('info', 'count')]!, VT_MAX_COMP);
    for (let c = 0; c < nc; c++) {
      const cr = r0 + c * VtPartRows.rows;
      const col = [0, 1, 2, 3].map(j => this.row(cr + j));
      const q = [0, 1, 2].map(r => col[0]![r]! * pl[0] + col[1]![r]! * pl[1] + col[2]![r]! * pl[2] + col[3]![r]!) as V3;
      const info = [0, 1, 2, 3].map(j => tu[4 * (cr + VtPartRows.at.info) + j]!), geo = this.row(cr + VtPartRows.at.geom);
      const gb = info[2]!, geom = this.row(gb);
      const r = Math.max(Math.hypot(q[0], q[1]), 1e-9), u = Math.log(r / geom[0]) / geom[1];
      const turns = (Math.atan2(q[1], q[0]) - this.gasBlockRow(gb, u, 0)[3]) / (2 * Math.PI), v = turns - Math.floor(turns);
      const texel = r * Math.max(geom[1] / geom[2], 2 * Math.PI / geom[3]);
      const levels = this.tree.gas.levels;
      const lod = clamp(Math.log2(Math.max(fpl * geo[0], 1e-30) / texel), 0, levels - 1);
      const l0 = Math.floor(lod), l1 = Math.min(l0 + 1, levels - 1), f = lod - l0;
      const map: V4 = [0, 0, 0, 0], aux: V4 = [0, 0, 0, 0];
      for (let k = 0; k < 2; k++) {
        const l = k ? l1 : l0, w = k ? f : 1 - f;
        if (w <= 0) continue;
        const n: [number, number] = [Math.max(1, Math.floor(geom[2] / 2 ** l)), Math.max(1, Math.floor(geom[3] / 2 ** l))];
        const a = this.gasBilinear(2 * info[0]!, l, n, u, v), b = this.gasBilinear(2 * info[0]! + 1, l, n, u, v);
        for (let ch = 0; ch < 4; ch++) { map[ch] = map[ch]! + a[ch]! * w; aux[ch] = aux[ch]! + b[ch]! * w; }
      }
      const edge = clamp((1 - u) * geom[2], 0, 1) * geo[1];
      for (let ch = 0; ch < 4; ch++) g.a[ch] = g.a[ch]! + map[ch]! * edge;
      g.clumped += aux[3] * edge * (1 + this.row(this.sysU(sys, VtSystemFloat.tables) + VtSysRow.afar)[0]);
      g.young += aux[2] * edge * geo[0] ** 2;
      g.dig += aux[1] * edge * geo[0] ** 2;
      if (info[1]! & 1) g.d = (q[2] - aux[0]) / geo[0];
    }
    return g;
  }

  heights(pl: V3): { h: V4; dig: number } {
    const g = this.row(this.sysRow + VtSysRow.geom);
    const u = Math.log(Math.max(Math.hypot(pl[0], pl[1]), 1e-9) / g[0]) / g[1];
    const row = this.gasRow(u, 0);
    return { h: [Math.max(row[0], 1e-9), Math.max(row[1], 1e-9), Math.max(row[2], 1e-9), g[3]], dig: this.row(this.sysRow + VtSysRow.dig)[0] };
  }

  // ---------------------------------------------------------- bricks
  /** Hardware-style trilinear, clamp to edge, texel centres at (i + .5) / n. */
  atlas(i: number, uvw: V3): V4 {
    const a = [this.tree.atlas.c0, this.tree.atlas.c1, this.tree.atlas.c2][i]!;
    const [nx, ny, nz] = a.dims;
    const c = uvw.map((u, k) => u * a.dims[k]! - 0.5);
    const i0 = c.map(Math.floor), f = c.map((x, k) => x - i0[k]!);
    const out: V4 = [0, 0, 0, 0];
    for (let corner = 0; corner < 8; corner++) {
      const o = [corner & 1, (corner >> 1) & 1, (corner >> 2) & 1];
      const w = o.reduce((s, b, k) => s * (b ? f[k]! : 1 - f[k]!), 1);
      if (w === 0) continue;
      const x = clamp(i0[0]! + o[0]!, 0, nx - 1), y = clamp(i0[1]! + o[1]!, 0, ny - 1), z = clamp(i0[2]! + o[2]!, 0, nz - 1);
      const t = 4 * (x + nx * (y + ny * z));
      for (let ch = 0; ch < 4; ch++) out[ch] = out[ch]! + w * a.data[t + ch]!;
    }
    return out;
  }
  atlasDims(_i: number): V3 { return this.tree.atlas.c0.dims; }

  private uvw(word: number, owner: number, pl: V3, dims: V3, stored: number, interior: number, flatZ: number): V3 {
    const slot = word & VT_SLOT_MASK, sub = (word >>> 20) & 3, flat = (word & VT_FLAT) !== 0;
    const sd = dims.map(d => Math.floor(d / stored));
    const o = [slot % sd[0]!, Math.floor(slot / sd[0]!) % sd[1]!, Math.floor(slot / (sd[0]! * sd[1]!))].map(x => x * stored);
    const e = VtTwin.edge(this.level(owner)), lo = this.boxLo(owner);
    const u = pl.map((p, k) => clamp((p - lo[k]!) * (interior / e), 0, interior));
    const z = (flat ? 0.25 * u[2]! : u[2]!) + sub * flatZ;
    return [(o[0]! + 1 + u[0]!) / dims[0], (o[1]! + 1 + u[1]!) / dims[1], (o[2]! + 1 + z) / dims[2]];
  }
  dustOwner(n0: number) {
    let n = n0;
    for (let i = 0; i < 24 && n !== VT_NONE; i++) {
      const w = this.nodeW(n, VtNodeWord.dust);
      if ((w & VT_SLOT_MASK) !== VT_NO_SLOT) {
        if (w & VT_RESIDENT) return n;
        this.stats.contentMiss++;
      }
      const up = this.parent(n);
      n = up === VT_NO_PARENT ? VT_NONE : up;
    }
    return VT_NONE;
  }
  fetchDust(n: number, pl: V3): number {
    const o = this.dustOwner(n);
    if (o === VT_NONE) return 0;
    const uvw = this.uvw(this.nodeW(o, VtNodeWord.dust), o, pl, this.atlasDims(1), 18, 16, 6);
    u32v[0] = this.nodeW(o, VtNodeWord.scaleDust); const s = f32v[0]!;
    return this.atlas(1, uvw)[0] * s;
  }

  // ---------------------------------------------------------- prims
  primRange(n: number): [number, number] { const w = this.nodeW(n, VtNodeWord.prims); return [w & 0xfffff, w >>> 20]; }
  private prim(i: number) {
    const b = i * VT_PRIM_FLOATS, f = this.tree.prims;
    const g = (k: number) => f[b + k]!, flags = this.primU32[b + 3]!;
    return { centre: [g(0), g(1), g(2)] as V3, kind: flags & 0xff, flags,
      rows: [[g(4), g(5), g(6)], [g(8), g(9), g(10)], [g(12), g(13), g(14)]] as V3[],
      params: [g(16), g(17), g(18), g(19)] as V4, params2: [g(20), g(21), g(22), g(23)] as V4 };
  }
  cavity(n: number, pl: V3) {
    const r = { f: 1, blend: 0, wall: 1e20, sol: [0, 0, 0, 0] as V4, plane: 0, h: [1, 1, 1] as V3 };
    const [first, count] = this.primRange(n);
    for (let i = 0; i < count; i++) {
      const q = this.prim(first + i);
      if (q.kind !== VtPrimKind.CAVITY) break; // cavities first
      const d = pl.map((x, k) => x - q.centre[k]!) as V3;
      const a = q.params[0];
      let f = 1;
      if (q.params[3] > 0) {
        const rr = Math.hypot(Math.hypot(d[0], d[1]) / a, d[2] / (d[2] > 0 ? q.params[1] : q.params[2]));
        if (rr === 0) f = 0;
        else { const off = Math.hypot(...d) * (1 - 1 / rr), hw = 0.5 * q.params[3]; f = smoothstep(-hw, hw, off); }
      } else {
        const s = Math.sqrt((d[0] * d[0] + d[1] * d[1]) / (a * a) + d[2] * d[2] / (q.params[1] * q.params[1]));
        f = mix(q.params2[0], 1, smoothstep(0.8, 1.2, s));
      }
      r.f *= f;
      const b = 1 - smoothstep(a, 2 * a, Math.hypot(d[0], d[1]));
      if (b > r.blend) {
        r.blend = b; r.wall = q.params2[1]; r.sol = [q.rows[0]![0]!, q.rows[0]![1]!, q.rows[0]![2]!, q.rows[1]![0]!];
        r.plane = q.rows[1]![1]!; r.h = [q.rows[2]![0]!, q.rows[2]![1]!, q.rows[2]![2]!];
      }
    }
    return r;
  }

  // ---------------------------------------------------------- cursor
  vtBegin(ray: VtRay): VtCursor {
    const c: VtCursor = { ray, t: ray.t0, nInst: 0, reach: 0, inst: [], tIn: [], tOut: [], node: [VT_NONE, VT_NONE, VT_NONE, VT_NONE], tExit: [-1e30, -1e30, -1e30, -1e30] };
    const found: [number, number, number][] = [];
    for (let s = 0; s < this.tree.frame.systems; s++) {
      const [ta, tb] = this.slab(s, ray.o, ray.d);
      const a = Math.max(ta, ray.t0), b = Math.min(tb, ray.t1);
      if (!(b > a)) continue;
      if (found.length === 4) { this.stats.overlapDrop++; continue; }
      found.push([s, a, b]);
      found.sort((x, y) => x[1] - y[1]);
    }
    c.nInst = found.length;
    found.forEach(([s, a, b], k) => {
      c.inst[k] = s; c.tIn[k] = a; c.tOut[k] = b;
      c.reach = Math.max(c.reach, Math.hypot(...this.toLocal(s, ray.o)) / Math.max(Math.hypot(...this.dirToLocal(s, ray.d)), 1e-30));
    });
    return c;
  }
  vtNext(c: VtCursor, seeEmpty: boolean): VtSpan {
    const span: VtSpan = { t0: c.t, t1: c.t, n: 0, sys: [], node: [], kappaMax: 0, kappaMin: 0, emisMax: 0, stepDust: 0, stepStar: 0, level: 0, prims: [0, 0] };
    for (let it = 0; it < 256; it++) {
      const t = c.t;
      span.t0 = t; span.n = 0; span.sys = []; span.node = [];
      if (t >= c.ray.t1) { span.t1 = c.ray.t1; return span; }
      let t1 = c.ray.t1, anyAhead = false, allEmpty = true;
      const tq = t + Math.max((Math.abs(t) + c.reach) * 4e-6, 1e-9);
      const fp = c.ray.fp0 + c.ray.fpRate * tq;
      for (let k = 0; k < c.nInst; k++) {
        if (c.tOut[k]! <= t) continue;
        anyAhead = true;
        if (c.tIn[k]! > t) { t1 = Math.min(t1, c.tIn[k]!); continue; }
        const s = c.inst[k]!;
        const ol = this.toLocal(s, c.ray.o), dl = this.dirToLocal(s, c.ray.d);
        if (c.node[k] === VT_NONE || t >= c.tExit[k]!) {
          const lev = Math.floor(this.vtLevel(fp * this.localPerWorld(s), s));
          const [n, leave] = this.enter(s, c.node[k]!, ol, dl, tq, lev);
          c.node[k] = n;
          c.tExit[k] = n === VT_NONE ? Math.min(c.tOut[k]!, tq + VtTwin.edge(this.rootLevel(s)) / Math.max(Math.hypot(...dl), 1e-30))
            : Math.min(leave, c.tOut[k]!);
        }
        t1 = Math.min(t1, c.tExit[k]!);
        const n = c.node[k]!;
        if (n === VT_NONE) continue;
        if (span.n === VT_MAX_OVERLAP) { this.stats.overlapDrop++; continue; }
        span.sys.push(s); span.node.push(n); span.n++;
        if (!(this.nodeW(n, VtNodeWord.dust) & VT_EMPTY) || this.nodeW(n, VtNodeWord.prims)) allEmpty = false;
      }
      span.t1 = Math.max(t1, tq);
      c.t = span.t1;
      if (!anyAhead) { span.n = 0; span.t1 = c.ray.t1; c.t = span.t1; return span; }
      if (span.n === 0 || (allEmpty && !seeEmpty)) continue;
      const s0 = span.sys[0]!, n0 = span.node[0]!, lw = this.localPerWorld(s0);
      const kb = f16Unpack(this.nodeW(n0, VtNodeWord.kappa)), cv = f16Unpack(this.nodeW(n0, VtNodeWord.curv));
      span.kappaMin = kb[0] * lw; span.kappaMax = kb[1] * lw * (1 + this.row(this.sysU(s0, VtSystemFloat.tables) + VtSysRow.afar)[0]);
      span.emisMax = f16Unpack(this.nodeW(n0, VtNodeWord.emis))[0];
      span.stepDust = cv[0] / lw; span.stepStar = cv[1] / lw;
      span.level = this.vtLevel(fp * lw, s0);
      span.prims = this.primRange(n0);
      this.stats.spans++;
      return span;
    }
    span.t1 = c.t;
    return span;
  }

  // ---------------------------------------------------------- sampling
  vtSample(s: VtSpan, p: V3, fp: number, mask: number): VtPhys {
    const x: VtPhys = { p, sys: s.n > 0 ? s.sys[0]! : 0, kappa: [0, 0, 0, 0], kappaClumped: 0, kappaHalo: 0, s2: 0, phi: [1, 1],
      mass: new Array(8).fill(0), mh: [0, 0, 0, 0], neb: [0, 0, 0, 0] };
    for (let k = 0; k < s.n; k++) {
      const sys = s.sys[k]!;
      this.load(sys);
      const lw = this.localPerWorld(sys), pl = this.toLocal(sys, p), fpl = Math.max(fp, this.tree.frame.pix[1]) * lw;
      const lev = this.vtLevel(fpl, sys), lv = Math.floor(lev);
      const n = this.locate(sys, s.node[k]!, pl, lv);
      if (n === VT_NONE) continue;
      const up = this.parent(n);
      const w = this.level(n) === lv && up !== VT_NO_PARENT && lev < this.maxLevel(sys) ? 1 - (lev - lv) : 0;
      if (mask & (VT_DUST | VT_NEB)) {
        let haloC1 = this.fetchDust(n, pl);
        if (w > 0) {
          haloC1 = mix(haloC1, this.fetchDust(up, pl), w);
        }
        const hs = this.heights(pl), gd = this.gasDirect(sys, pl, fpl), d = gd.d;
        const h = hs.h;
        const cav = this.cavity(s.node[k]!, pl);
        let phi = [1, 1], detail = [1, 1];
        if ((mask & VT_GAMER) && (mask & VT_DUST)) {
          const pair = this.dustPair(dustPoint(pl, this.field!.flat ? pl[2] : d), [fpl, Math.max(fpl, cav.wall)]);
          phi = [pair[0], pair[2]]; detail = [pair[0] / Math.max(1e-3, pair[1]), pair[2] / Math.max(1e-3, pair[3])];
        }
        if (k === 0) x.phi = [mix(phi[0]!, detail[0]!, cav.blend), phi[0]!];
        if (mask & VT_DUST) {
          const kap = [gd.a[0] * VtTwin.sech2(d, h[0]), gd.a[1] * VtTwin.sech2(d, h[1]), gd.a[2] * VtTwin.sech2(d, h[2]), gd.a[3] * VtTwin.expp(d, h[3])];
          const layer = cav.blend > 0 ? VtTwin.solarLayer(cav, pl[2], hs.h[3]) : [0, 0, 0, 0];
          const calm = [0, 0, this.field!.flat ? 0 : VT_CALM * Math.exp(-this.row(this.sysU(sys, VtSystemFloat.tables) + VtSysRow.dig)[1] * gd.young), 0];
          const of = (f: number[], i: number) => mix(f[0]!, f[1]!, calm[i]!);   // vt_phase_phi
          kap.forEach((v, i) => { x.kappa[i] = x.kappa[i]! + (v * of(phi, i) * (1 - cav.blend) + layer[i]! * of(detail, i)) * cav.f * lw; });
          x.kappaClumped += gd.clumped * VtTwin.sech2(d, h[0]) * phi[0]! * (1 - cav.blend) * cav.f * lw;
          x.kappaHalo += haloC1 * this.haloProfile(pl) * this.haloInside(pl) * lw;  // the halo is outside the disc ISM the cavity evacuates
        }
        if (mask & VT_NEB) {
          const l3 = lw ** 3;
          x.neb[0] += gd.young * VtTwin.gauss(d, h[0]) * l3;
          x.neb[1] += gd.dig * VtTwin.expp(d, hs.dig) * l3;
        }
      }
    }
    this.stats.samples++;
    return x;
  }

  vtKappa3(sys: number, x: VtPhys): V3 {
    const f = this.row(this.sysU(sys, VtSystemFloat.tables) + VtSysRow.bands);
    const total = x.kappa[0] + x.kappa[1] + x.kappa[2] + x.kappa[3] + x.kappaClumped + x.kappaHalo;
    return [total * f[0] * f[3], total * f[1] * f[3], total * f[2] * f[3]];
  }

  static hg(c: number, g: number) { const g2 = g * g; return (1 - g2) / Math.max(1 + g2 - 2 * g * c, 1e-6) ** 1.5; }

  /** Integrated band sums from the catalogue spectra reduction. */
  nebHii: V3 = [0, 0, 0];
  nebDig: V3 = [0, 0, 0];
  vtEmit3(x: VtPhys, mask: number): V3 {
    const j: V3 = [0, 0, 0];
    if (mask & VT_NEB) for (let c = 0; c < 3; c++) j[c] = x.neb[0] * this.nebHii[c]! + x.neb[1] * this.nebDig[c]!;
    return j;
  }

  vtHandoff3(_x: VtPhys, _fp: number): V3[] { return Array.from({ length: 8 }, () => [1, 1, 1] as V3); }

  private groupMiss(q: ReturnType<VtTwin['prim']>, ol: V3, dl: V3, begin: number, t0: number, t1: number, fp0: number, fpRate: number, lw: number, want: number): number {
    const mask = q.params[3] >>> 0, skip = q.params[2] >>> 0;
    if ((mask & want) === 0) return skip;
    const oc: V3 = [ol[0] - q.centre[0], ol[1] - q.centre[1], ol[2] - q.centre[2]];
    const vv = Math.max(dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2], 1e-30);
    const tc = -(oc[0] * dl[0] + oc[1] * dl[1] + oc[2] * dl[2]) / vv;
    const lo = (mask & (1 << VtPrimKind.CLOUD)) !== 0 && t0 <= begin ? -1e30 : t0;
    const clamped = clamp(tc, lo, t1);
    const nx = oc[0] + clamped * dl[0], ny = oc[1] + clamped * dl[1], nz = oc[2] + clamped * dl[2];
    const r0 = q.params[0], kFp = q.params[1];
    let lim = r0;
    if (kFp > 0) {
      const speed = Math.sqrt(vv);
      const beta = kFp * fpRate * lw / speed;
      const tFp = (Math.max(tc, t1, 0) + (r0 + kFp * Math.max(fp0, 0) * lw) / speed) / Math.max(1 - beta, 0.25);
      lim += kFp * Math.max(fp0 + fpRate * tFp, 0) * lw;
    }
    return nx * nx + ny * ny + nz * nz > lim * lim ? skip : 0;
  }

  vtPrims(s: VtSpan, ray: VtRay): VtPrimHit[] {
    const hits: (VtPrimHit & { ord: number })[] = [];
    const want = (1 << VtPrimKind.CLOUD) | (1 << VtPrimKind.CLUSTER);
    for (let k = 0; k < s.n; k++) {
      const sys = s.sys[k]!;
      this.load(sys);
      const lw = this.localPerWorld(sys), ol = this.toLocal(sys, ray.o), dl = this.dirToLocal(sys, ray.d);
      const [first, count] = this.primRange(s.node[k]!);
      for (let i = 0; i < count; i++) {
        const q = this.prim(first + i);
        if (q.kind === VtPrimKind.GROUP) { i += this.groupMiss(q, ol, dl, ray.t0, s.t0, s.t1, ray.fp0, ray.fpRate, lw, want); continue; }
        if (q.kind !== VtPrimKind.CLOUD && q.kind !== VtPrimKind.CLUSTER) continue;
        const ord = ((k << 12) | (i > 0 ? (q.flags >>> 8) & 0xfff : 0)) >>> 0;
        // WGSL v * m with m's columns = rows[c]: component c = dot(v, rows[c]).
        const mul = (v: V3) => q.rows.map(r => v[0] * r[0]! + v[1] * r[1]! + v[2] * r[2]!) as V3;
        const u0 = mul([ol[0] - q.centre[0], ol[1] - q.centre[1], ol[2] - q.centre[2]]), v = mul(dl);
        const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const vv = Math.max(dot(v, v), 1e-30), ts = -dot(u0, v) / vv;
        const wq = [u0[0] + ts * v[0], u0[1] + ts * v[1], u0[2] + ts * v[2]] as V3;
        const wide = (ray.fp0 + ray.fpRate * Math.max(ts, 0)) * lw, soft = q.kind === VtPrimKind.CLUSTER ? 1 / (1 + 0.25 / 3 * wide * wide * q.rows.reduce((a, r) => a + dot(r as V3, r as V3), 0)) : 1; // vt_glow_soft
        const qq = dot(wq, wq) * soft;
        const cloud = q.kind === VtPrimKind.CLOUD, at = cloud ? Math.max(ts, ray.t0) : ts;
        if (qq > 30 || at < s.t0 || at >= s.t1) continue;
        const mean = q.params[0] * Math.hypot(...dl) * Math.exp(-0.5 * qq) / Math.sqrt(vv) * (.5 - VtTwin.gaussCdf((ray.t0 - ts) * Math.sqrt(vv), 1));
        if (cloud && mean < 1e-4) continue;  // VT_CLOUD_LEAST
        const full = hits.length >= 16;
        if (q.kind === VtPrimKind.CLUSTER) {
          const jRec = q.params[0] * soft * Math.hypot(...dl) * Math.exp(-0.5 * qq) / Math.sqrt(vv) * lw * lw;
          if (full) {
            let worst = -1;
            for (let h = 0; h < hits.length; h++) if (hits[h]!.kind === VtPrimKind.CLUSTER && (worst < 0 || hits[h]!.ord > hits[worst]!.ord)) worst = h;
            if (worst < 0 || ord >= hits[worst]!.ord) continue;
            hits.splice(worst, 1);
          }
          hits.push({ t: ts, tauV: 0, jRec, kind: q.kind, prim: first + i, ord });
          continue;
        }
        const pl = ol.map((x, c) => x + at * dl[c]!) as V3;
        const sBig = 1 / Math.sqrt(Math.min(...q.rows.map(r => dot(r as V3, r as V3))));
        const fp = (ray.fp0 + ray.fpRate * Math.max(at, 0)) * lw;
        const fine = Math.max(fp, 0.02 * sBig), coarse = Math.max(fine, Math.min(2 * sBig, q.params[1]));
        const detail = this.cloudDetail(pl, dl.map(x => x / Math.sqrt(vv)) as V3, q.centre[2]!, [fine, coarse], mean, q.params![3] ?? 0);
        const col = mean * detail;
        if (full) {   // the nearest cloud takes this one's gas too
          let near: (VtPrimHit & { ord: number }) | undefined;
          for (const h of hits.sort((a, b) => a.t - b.t)) if (h.kind === VtPrimKind.CLOUD && (!near || Math.abs(h.t - at) < Math.abs(near.t - at))) near = h;
          if (near) { near.t += (at - near.t) * col / Math.max(near.tauV + col, 1e-30); near.tauV += col; }
          continue;
        }
        hits.push({ t: at, tauV: col, jRec: 0, kind: VtPrimKind.CLOUD, prim: first + i, ord });
      }
    }
    return hits.sort((a, b) => a.t - b.t).map(({ t, tauV, jRec, kind, prim }) => ({ t, tauV, jRec, kind, prim }));
  }

  /** vt_profile_at: fraction from a to b (heights in scale heights) below which a share j of the integral of exp(-|x|) lies. */
  static profileAt(a: number, b: number, j: number): number {
    const x = Math.abs(b - a);
    if (x < 1e-3) return j;
    if (a * b >= 0) {
      const fromA = Math.abs(a) <= Math.abs(b), k = fromA ? j : 1 - j;
      const u = clamp(-Math.log(Math.max(1 - k * (1 - Math.exp(-x)), 1e-30)) / x, 0, 1);
      return fromA ? u : 1 - u;
    }
    const wa = 1 - Math.exp(-Math.abs(a)), y = j * (wa + 1 - Math.exp(-Math.abs(b))) - wa;
    return clamp((Math.abs(a) - Math.sign(y) * Math.log(Math.max(1 - Math.abs(y), 1e-30))) / x, 0, 1);
  }

  /** vt_sheet_at: heights where the step comes nearest to the sheet, and the point that stands for its dust. */
  private sheetAt(pa: V3, pb: V3, da: number, db: number, jitter: number) {
    const dd = db - da, w = this.row(this.sysRow + VtSysRow.geom)[3];
    const near = clamp(0.5 - 0.5 * (da + db) * dd / (dd * dd + w * w), 0, 1);
    const hs = this.heights(pa.map((v, i) => mix(v, pb[i]!, near)) as V3), k = 1.813799364 / hs.h[2];
    return { hs, s: VtTwin.profileAt(da * k, db * k, jitter) };
  }

  /** vt_halo_mean_exp: mean of haloProfile between heights za and zb. */
  private haloMeanExp(za: number, zb: number): number {
    const r = this.row(this.sysRow + VtSysRow.halo);
    if (r[2] <= 0) return 1;
    const phi1 = (x: number) => x < 1e-3 ? 1 - x * (0.5 - x / 6) : (1 - Math.exp(-x)) / x;
    const a = (za - r[1]) / r[2], b = (zb - r[1]) / r[2], dz = Math.abs(b - a), aa = Math.abs(a), bb = Math.abs(b);
    if (dz < 1e-5) return Math.exp(-0.5 * Math.abs(a + b));
    return a * b < 0 ? (aa * phi1(aa) + bb * phi1(bb)) / dz : Math.exp(-Math.min(aa, bb)) * phi1(dz);
  }

  vtSheetColumn(s: VtSpan, ray: VtRay, ta: number, tb: number): V4 {
    const col: V4 = [0, 0, 0, 0];
    for (let k = 0; k < s.n; k++) {
      const sys = s.sys[k]!;
      this.load(sys);
      const lw = this.localPerWorld(sys), ol = this.toLocal(sys, ray.o), dl = this.dirToLocal(sys, ray.d);
      const at = (t: number) => ol.map((x, i) => x + dl[i]! * t) as V3;
      const tm = 0.5 * (ta + tb), pm = at(tm);
      const fpl = Math.max(ray.fp0 + ray.fpRate * tm, this.tree.frame.pix[1]) * lw;
      const da = this.gasDirect(sys, at(ta), fpl).d, db = this.gasDirect(sys, at(tb), fpl).d;
      const sh = this.sheetAt(at(ta), at(tb), da, db, ray.jitter), hs = sh.hs, h = hs.h;
      const gm = this.gasDirect(sys, at(mix(ta, tb, sh.s)), fpl);
      const len = (tb - ta) * Math.hypot(...dl);
      const cv = this.cavity(s.node[k]!, pm), cav = cv.f;
      const dd = db - da;
      let f: V4;
      if (Math.abs(dd) > 0.05 * Math.min(...h)) {
        const r = len / Math.abs(dd), sg = Math.sign(dd);
        f = [VtTwin.sech2CdfDiff(da, db, h[0]), VtTwin.sech2CdfDiff(da, db, h[1]),
          VtTwin.sech2CdfDiff(da, db, h[2]), VtTwin.expCdfDiff(da, db, h[3])].map(v => v * sg * r) as V4;
      } else {
        const pr = (d: number) => [VtTwin.sech2(d, h[0]), VtTwin.sech2(d, h[1]), VtTwin.sech2(d, h[2]), VtTwin.expp(d, h[3])];
        const pa = pr(da), pm = pr(0.5 * (da + db)), pb = pr(db);
        f = pa.map((v, i) => (v + 4 * pm[i]! + pb[i]!) * len / 6) as V4;
      }
      // The solar layer's share (Simpson over the step, blend at the midpoint).
      let lay: V4 = [0, 0, 0, 0];
      if (cv.blend > 0) {
        const la = VtTwin.solarLayer(cv, at(ta)[2], hs.h[3]), lm = VtTwin.solarLayer(cv, pm[2], hs.h[3]), lb = VtTwin.solarLayer(cv, at(tb)[2], hs.h[3]);
        lay = la.map((v, i) => (v + 4 * lm[i]! + lb[i]!) * len / 6) as V4;
      }
      const wm = 1 - cv.blend;
      col[0] += ((gm.a[0] * f[0] + gm.clumped * f[0]) * wm + lay[0]) * cav;
      col[1] += (gm.a[1] * f[1] * wm + lay[1]) * cav;
      col[2] += (gm.a[2] * f[2] * wm + lay[2]) * cav;
      const hc = this.haloChord(ol, dl), ha = Math.max(ta, hc[0]), hb = Math.min(tb, hc[1]);
      col[3] += (gm.a[3] * f[3] * wm + lay[3]) * cav;
      if (hb > ha) {
        const za = at(ha)[2], zb = at(hb)[2], r = this.row(this.sysRow + VtSysRow.halo);
        const th = mix(ha, hb, r[2] > 0 ? VtTwin.profileAt((za - r[1]) / r[2], (zb - r[1]) / r[2], ray.jitter) : ray.jitter);
        const n = this.locate(sys, s.node[k]!, at(th), Math.floor(this.vtLevel(fpl, sys)));
        if (n !== VT_NONE) col[3] += this.fetchDust(n, at(th)) * this.haloMeanExp(za, zb) * this.haloFade(dl, hc, ha, hb) * (hb - ha) * Math.hypot(...dl);
      }
    }
    return col;
  }
}
