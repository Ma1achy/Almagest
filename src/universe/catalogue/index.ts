import { two } from '../det';
import { blank, pickRows, slice } from './entries';
export { pickRows } from './entries';
import { addressRow, cellIndex, checkTile, compareAddress, keyOf } from '../rows';
export { addressRow, keyOf } from '../rows';
// The universe, asked. See interface.ts for what each question means.
//
// A search walks one octree: tiles of level 6 (512 Mpc wide, haloes over 1.4e15 Suns)
// down to level 12 (8 Mpc, 4e9 Suns). A tile is opened only if the brightest galaxy its
// haloes could hold would pass the cut at its nearest point, and only if its haloes can
// lie in the region asked about. So a far view needs the coarse levels alone.
import { judgeOf, SkyMean, Z_STOP, type Judge } from '../sky/mean';
import type { Name } from '../census/chance';
import { expansion, FURTHEST_GYR, HUBBLE_GYR } from '../census/cosmos';
import { type Galaxy, type Path } from '../census/galaxy';
import { BAND_NAMES, NB } from '../census/starlight';
import { mostLight } from '../address/bounds';
import { COSMOLOGY, ETA_NOW, etaOf, growth, growth2, radiusOf, snap, zAtAge, zOfEta } from '../time/cosmology';
import { COARSEST, sample, spacing, TIDE } from '../address/field';
import { squeeze, type PullTile } from '../web/squeeze';
import { D2_NOW, DEEPEST, hostBytes, lawHosts, LEAST, peakHosts, pathFor, SUBS, type HostTile } from './hosts';
import { ENTRY_BYTES, KNOTS, TILE, type Address, type Catalogue, type Clock, type Cone, type Cut, type Edit, type FarEntries, type GalaxyRecord, type Haloes, type HaloTile, type LatticeCell, type Pair, type Place, type Vec3, type Wish } from '../interface';
import { atLimit as fadeOf } from '../units';
import { axisOf, beyond, lightAt, packEntry, placeEntry, recordOf, turnOf } from '../time/light';
import { family, memberAt, momentAt, orbit, type Member, type Moment } from './members';
import { release } from '../kernels';
import { massOfRung } from '../web/peaks';
import { standShares, standsPerOctant, tileMpc } from '../web/stands';
import { FINEST, Web } from '../web/tree';

const PC = 1e6;
/** Furthest any halo is ever moved, Mpc: only for tiles whose parent is not known yet. */
const FAR_PULL = 32;
export { snap };
const less = (a: Place, b: Place): Vec3 => [0, 1, 2].map(i => a.cell[i]! - b.cell[i]! + (a.offset[i]! - b.offset[i]!) / PC) as Vec3;
export const placeOf = (x: Vec3): Place => ({ cell: x.map(Math.round) as Vec3, offset: x.map(v => (v - Math.round(v)) * PC) as Vec3 });
export const mpcOf = (p: Place): Vec3 => p.cell.map((c, i) => c + p.offset[i]! / PC) as Vec3;
export const NOW: Clock = { etaNow: ETA_NOW, s: 0, origin: { cell: [0, 0, 0], offset: [0, 0, 0] } };

/** A halo has gathered its matter to 200 times the mean: so many times nearer than it lay at the start. */
const DENSER = 200 ** (1 / 3);
/** Largest mass a tile's haloes can have. */
const topOf = (level: number) => level <= COARSEST ? 6e15 : level <= FINEST ? massOfRung(level, 2) * 3.2 : level === FINEST + 1 ? 1.6e13 : LEAST[level - FINEST - 2]!;
const moments = new Map<number, Moment>();
function momentOf(eta: number): Moment {
  let m = moments.get(eta);
  if (!m) { if (moments.size > 4000) moments.clear(); moments.set(eta, m = momentAt(zOfEta(eta))); }
  return m;
}

/** Light of one member, kept while its time stays. */
interface Lit { slots: number[]; name: Name; at: Vec3; speed: Vec3; halo: number; light: Float32Array; bytes: Uint8Array; stars: number; /** How far its light reaches, comoving Mpc. */ reach: number }
interface Family { eta: number; least: number; lit: Lit[] }

/** How far from its centre a family can reach, comoving Mpc: its shell of early matter, less what growth D has drawn in, or its satellites. */
const familyReach = (mass: number, D: number) => 1.5 + radiusOf(mass) * 1.3 * Math.max(0.08, 1 - D);

/** Which of n workers owns a tile: everything below one tile of level 7 stays together. */
const part = (level: number, c: Vec3, n: number) => { const d = 2 ** Math.max(0, level - TIDE), [x, y, z] = c.map(v => Math.floor(v / d)) as Vec3; return (((x * 5 + y * 3 + z + (level < TIDE ? 1 : 0)) % n) + n) % n; };

/** A test on where and how bright. */
interface Region {
  /** Distance range, axis and opening from `from`. */ from: Vec3; axis: Vec3; cos: number; near: number; far: number;
  clock: Clock & Pick<Cone, 'eyeRadiusMpc'>; aCam: number; share?: [number, number]; trace?: Trace;
}
const wide = (box: ArrayLike<number>, o: number, from: Vec3) => {
  let near = 0, r = 0;
  const c: Vec3 = [0, 0, 0];
  for (let a = 0; a < 3; a++) { const lo = box[o + a]! - from[a]!, hi = box[o + a + 3]! - from[a]!, h = (hi - lo) / 2; c[a] = (lo + hi) / 2; r += h * h; const d = lo > 0 ? lo : hi < 0 ? -hi : 0; near += d * d; }
  return { near: Math.sqrt(near), mid: c, radius: Math.sqrt(r) };
};
/** Could a box hold anything of the region? */
function meets(g: Region, box: ArrayLike<number>, o: number, more: number) {
  if (!(box[o]! <= box[o + 3]!)) return false;
  const w = wide(box, o, g.from), R = w.radius + more, d = Math.hypot(...w.mid);
  if (w.near - more > g.far || d + R < g.near) return false;
  if (g.cos <= -1 || d <= R) return true;
  const angle = Math.acos(Math.max(-1, Math.min(1, (w.mid[0] * g.axis[0] + w.mid[1] * g.axis[1] + w.mid[2] * g.axis[2]) / d)));
  return angle - Math.asin(R / d) <= Math.acos(g.cos);
}

export interface Found { t: HostTile; i: number; l: Lit; x: Vec3; eta: number; z: number; a: number; rank: number; order: number }
export const LIT_BYTES = 260;
/** What one question did with the tiles, and what it met that is too faint for it. */
export interface Trace { asked: Map<string, LatticeCell>; made: Set<string>; late: Set<string>; missed: Found[]; faint: Found[] }
/** A galaxy is in view while any of its light is: out to this many half-light radii (99 % of a disc, 90 % of a spheroid). */
const REACH_OF_LIGHT = 6;
/** Is a thing at p (distance r, reaching `size`) inside a cone? */
const inCone = (px: number, py: number, pz: number, r: number, size: number, axis: Vec3, cos: number, open: number) => {
  if (cos <= -1 || r <= size) return true;
  const c = (px * axis[0] + py * axis[1] + pz * axis[2]) / r;
  return c >= cos || Math.acos(Math.max(-1, c)) - Math.asin(size / r) <= open;
};
/** Steps of distance in the brightness table: 10 kpc to 15 Gpc. */
const STEPS = 180, D0 = 0.01, LN_RATIO = Math.log(1.5e6) / STEPS, RATIO = Math.exp(LN_RATIO);
/** How far (Mpc) and how much (radians) a camera may move before the tree is walked again. */
const SLACK = 0.25, TURN = 0.05;    // a narrow view gets no more room than its own width, or its cone would be mostly room

export interface Options { seed?: number; causes?: Path['causes']; /** Bytes for haloes and light, and for the fields they are made from. */ hostRoom?: number; fieldRoom?: number }

export class Sky implements Catalogue {
  readonly cosmology = COSMOLOGY;
  readonly web: Web;
  readonly tiles = new Map<string, HostTile>();
  readonly families = new Map<HostTile, Map<number, Family>>();
  private hostBytes = 0; private litBytes = 0;
  private changes = new Map<string, Edit>();
  private readonly seed: number; private readonly room: number;
  /** Tiles a search wanted and was not allowed to make. */
  private missing = 0;
  constructor(private readonly o: Options = {}) { this.seed = o.seed ?? 1; this.room = o.hostRoom ?? 26e6; this.web = new Web(this.seed, o.fieldRoom ?? 30e6); }

  // --- tiles -------------------------------------------------------------------
  /** A tile's fields, for the matter between the galaxies (kinds/early/web/map.ts). */
  knot(level: number, cell: Vec3) { return this.web.knot(level, cell); }
  hosts(level: number, cell: Vec3): HostTile {
    const k = `${level}/${cell[0]}/${cell[1]}/${cell[2]}`, old = this.tiles.get(k);
    if (old) return old;
    checkTile(cell, spacing(level));
    const under = (c: Vec3, by: number) => c.map(v => Math.floor(v / by)) as Vec3;
    const t = level <= FINEST ? peakHosts(this.web.knot(level, cell), this.seed) : lawHosts(this.web.knot(FINEST, under(cell, 2 ** (level - FINEST))), level, cell, this.seed);
    this.tiles.set(k, t); this.hostBytes += hostBytes(t);
    return t;
  }
  private trim() {
    if (this.litBytes > this.room / 2) { this.families.clear(); this.litBytes = 0; }
    for (const [k, t] of this.tiles) { if (this.hostBytes + this.litBytes <= this.room) break; this.tiles.delete(k); this.families.delete(t); this.hostBytes -= hostBytes(t); }
  }
  private touch(k: string, t: HostTile) { this.tiles.delete(k); this.tiles.set(k, t); }

  /** Tiles that may matter, coarse first. `deepest(near)`: finest level worth opening at that distance. */
  private *walk(g: Region, deepest: (near: number) => number, make: boolean): Generator<HostTile> {
    for (const x of g.from) { cellIndex(Math.floor((x - g.far) / spacing(DEEPEST))); cellIndex(Math.floor((x + g.far) / spacing(DEEPEST))); }
    const h = spacing(COARSEST) * TILE, reach = g.far + FAR_PULL, lo = g.from.map(v => Math.floor((v - reach) / h)), hi = g.from.map(v => Math.floor((v + reach) / h));
    const box = new Float64Array(6), stack: [number, Vec3][] = [];
    // a family reaches past its halo: satellites, and before today all that is still to fall in
    const more = (level: number, near: number) => familyReach(topOf(level), growth(this.zNear(g, near)));
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
      const c: Vec3 = [x, y, z];
      for (let a = 0; a < 3; a++) { box[a] = c[a]! * h - FAR_PULL; box[a + 3] = (c[a]! + 1) * h + FAR_PULL; }
      if (meets(g, box, 0, 0) && deepest(wide(box, 0, g.from).near) >= COARSEST) stack.push([COARSEST, c]);
    }
    // near tiles last on the stack, so first out
    stack.sort((a, b) => Math.hypot(...b[1].map((v, i) => (v + 0.5) * h - g.from[i]!)) - Math.hypot(...a[1].map((v, i) => (v + 0.5) * h - g.from[i]!)));
    while (stack.length) {
      const [level, cell] = stack.pop()!, k = `${level}/${cell[0]}/${cell[1]}/${cell[2]}`;
      g.trace?.asked.set(k, { level, cell });
      let t = this.tiles.get(k);
      if (t) this.touch(k, t);
      else if (make) { t = this.hosts(level, cell); g.trace?.made.add(k); }
      else { this.missing++; g.trace?.late.add(k); continue; }
      const mine = !g.share || part(level, cell, g.share[1]) === g.share[0];
      if (mine && t.count && meets(g, t.box, 0, more(level, wide(t.box, 0, g.from).near))) yield t;
      if (level === DEEPEST) continue;
      for (let o = 7; o >= 0; o--) {
        const child: Vec3 = [2 * cell[0] + ((o >> 2) & 1), 2 * cell[1] + ((o >> 1) & 1), 2 * cell[2] + (o & 1)];
        if (g.share && level + 1 >= TIDE && part(level + 1, child, g.share[1]) !== g.share[0]) continue;
        for (let s = 0; s < SUBS; s++) {
          const q = 6 * (o * SUBS + s), near = wide(t.below!, q, g.from).near, m = more(level + 1, near);
          if (deepest(Math.max(0, near - m)) > level && meets(g, t.below!, q, m)) { stack.push([level + 1, child]); break; }
        }
      }
    }
  }
  private zNear(g: Region, near: number) {
    // the latest time seen at that distance or beyond: nearest to the origin of the clock
    if (!g.clock.s) return this.zAt(g.clock.etaNow);
    const o = less(g.clock.origin, placeOf(g.from)), d = Math.hypot(...o);
    return this.zAt(g.clock.etaNow - g.clock.s * Math.max(0, d < 1e-6 ? near : near - d > 0 ? near - d : 0));
  }
  private zAt(eta: number) { return momentOf(snap(Math.max(60, eta))).z; }

  // --- one halo at the time the clock shows -------------------------------------
  /** Place (Mpc) and moment of host i as the clock shows it. */
  private seen(t: HostTile, i: number, clock: Clock, out: Vec3): Moment | null {
    let m = momentOf(snap(clock.etaNow)), eta = clock.etaNow;
    const o = clock.s ? less(clock.origin, { cell: t.corner, offset: [0, 0, 0] }) : null;
    for (let pass = 0; ; pass++) {
      const u = m.D - 1, v = growth2At(m) - D2_NOW;
      for (let a = 0; a < 3; a++) out[a] = t.at[3 * i + a]! + t.pull[3 * i + a]! * u + t.pull2[3 * i + a]! * v;
      if (!o || pass === 3) break;
      eta = clock.etaNow - clock.s * Math.hypot(out[0] - o[0], out[1] - o[1], out[2] - o[2]);
      if (eta < 60) return null;
      const next = momentOf(snap(eta));
      if (next === m) break;
      m = next;
    }
    return m;
  }
  private pathOf(t: HostTile, i: number): Path { return pathFor(t.logM[i]!, t.speed[i]!, this.o.causes); }
  private nameOf(t: HostTile, i: number): Name { return { hi: t.name[2 * i]!, lo: t.name[2 * i + 1]! }; }
  private addressOf(t: HostTile, i: number, slots: number[]): Address { return { level: t.level, cell: [t.lattice[3 * i]!, t.lattice[3 * i + 1]!, t.lattice[3 * i + 2]!], path: [t.slot[i]!, ...slots] }; }
  private velocity(t: HostTile, i: number, m: Moment): Vec3 {
    // dx/dt of the two pulls: comoving km/s times a
    const z2 = m.z >= 0 ? Math.max(0, m.z - 0.01) : Math.max(-0.99, m.z - 0.01), z1 = m.z + 0.01, dt = (momentAt(z2).t - momentAt(z1).t), k = m.a * 977.792 / dt, d1 = growth(z2) - growth(z1), d2 = growth2(z2) - growth2(z1);
    return [0, 1, 2].map(a => k * (t.pull[3 * i + a]! * d1 + t.pull2[3 * i + a]! * d2)) as Vec3;
  }
  /** Members of host i down to halo mass `least`, with their light. Kept until its time changes. */
  private light(t: HostTile, i: number, m: Moment, eta: number, least: number): Lit[] {
    let kept = this.families.get(t);
    if (!kept) this.families.set(t, kept = new Map());
    const old = kept.get(i);
    if (old && old.eta === eta && old.least <= least) return old.lit;
    const name = this.nameOf(t, i), path = this.pathOf(t, i), base = this.velocity(t, i, m), lit: Lit[] = [];
    const known = new Map<string, Lit>(old && old.eta === eta ? old.lit.map(l => [l.slots.join(), l]) : []);
    for (const q of family(name, path, m, least)) {
      const before = known.get(q.slots.join());
      if (before) { lit.push(before); continue; }
      const one = this.shine(q, t, i, m, base);
      if (one) lit.push(one);
    }
    if (old) this.litBytes -= old.lit.length * LIT_BYTES;
    kept.set(i, { eta, least, lit }); this.litBytes += lit.length * LIT_BYTES;
    return lit;
  }
  private shine(q: Member, t: HostTile, i: number, m: Moment, base: Vec3): Lit | null {
    const g = this.edited(recordOf(q, m), t, i, q.slots);
    if (!g) return null;
    const bytes = new Uint8Array(ENTRY_BYTES), light = Float32Array.from(BAND_NAMES, b => g.seen[b]);
    packEntry(g, new DataView(bytes.buffer), 0, g.disturbed > 0.3);
    return { slots: q.slots, name: q.name, at: q.at, speed: this.speedOf(q, m, base), halo: q.from ? q.from.halo : g.halo, light, bytes, stars: g.stars, reach: REACH_OF_LIGHT * g.radius * (1 + g.z) / 1000 };
  }
  private speedOf(q: Member, m: Moment, base: Vec3): Vec3 {
    if (!q.from) return base;
    const dt = 0.002, a = orbit(q.from, q.into!, m), l = q.slots.length, b = orbit(q.from, q.into!, { ...m, t: m.t - dt, D: m.D * (1 - dt * expansion(m.z) / HUBBLE_GYR * 0.6) });
    return base.map((v, c) => v + (l ? (a[c]! - b[c]!) / dt * 977.792 * m.a : 0)) as Vec3;
  }
  private edited(g: Galaxy, t: HostTile, i: number, slots: number[]): Galaxy | null {
    if (!this.changes.size) return g;
    const e = this.changes.get(keyOf(this.addressOf(t, i, slots)));
    return !e ? g : e.hide ? null : { ...g, ...e.set };
  }

  // --- the two searches -----------------------------------------------------------
  private need: { key: string; table: Float64Array } | undefined;
  /** For steps of distance (STEPS of them, in equal ratios from 10 kpc), the lightest halo (log10) that could pass the cut there. */
  private needFor(g: Region, judge: Judge, cut: Cut): Float64Array {
    // the clock's origin is only known to a whole Mpc here, so that a small move keeps the table
    const off = g.clock.s ? Math.ceil(Math.hypot(...less(g.clock.origin, placeOf(g.from)))) : 0;
    const key = [off, g.clock.etaNow, g.clock.s, g.aCam, judge.cut, judge.flux, cut.bandWeights].join();
    if (this.need?.key === key) return this.need.table;
    const table = new Float64Array(STEPS + 1), top = new Float64Array(NB), aCam = g.aCam;
    for (let i = 0; i <= STEPS; i++) {
      const d = D0 * RATIO ** i, d1 = d * RATIO, near = off > d1 ? off - d1 - 1 : off ? Math.max(0, d - off) : d, far = d1 + off;
      const zs = g.clock.s ? [near, (near + far) / 2, far].map(x => this.zAt(g.clock.etaNow - g.clock.s * Math.max(0, x))) : [this.zAt(g.clock.etaNow)];
      let l = 9.2;
      for (; l < 15.7; l += 0.2) if (zs.some(z => {
        if (z > Z_STOP + 1) return false;
        const a = 1 / (1 + z), ratio = g.clock.s ? Math.min(1, a / aCam) : 1, dl = d * aCam * Math.max(1, aCam / a);
        for (const fell of [false, true]) { mostLight(l + 1e-3, z, fell, top); if (judge.of(top, 0, ratio, dl, z) <= judge.cut) return true; }
        return false;
      })) break;
      table[i] = l > 15.65 ? Infinity : l;
    }
    this.need = { key, table };
    return table;
  }
  /** What could pass from anywhere within `slack` Mpc of g.from. Candidates only: `finish` decides. */
  private candidates(g: Region, judge: Judge | null, cut: Cut, leastHalo: number, make: boolean, slack: number,
    cell?: (key: LatticeCell, galaxies: FarEntries) => void): Found[] {
    this.trim(); this.missing = 0;
    const madeBefore = this.web.made, found: Found[] = [];
    try {
      for (const { tile, rows } of this.byTile(g, judge, cut, leastHalo, make, slack)) {
        if (cell) {
          cell({ level: tile.level, cell: tile.cell }, this.finish(rows, g, judge));
          this.trim();
        } else for (const f of rows) found.push(f);
      }
    } finally {
      if (this.web.made > madeBefore) release();
    }
    return found;
  }
  /** The candidates of one tile after another; an empty list where it has none. */
  private *byTile(g: Region, judge: Judge | null, cut: Cut, leastHalo: number, make: boolean, slack: number) {
    const x: Vec3 = [0, 0, 0], minCos = g.cos, open = Math.acos(minCos), floor = Math.log10(Math.max(1, leastHalo));
    const table = judge ? this.needFor(g, judge, cut) : null;
    const needAt = (d: number) => table ? table[Math.max(0, Math.min(STEPS, Math.floor(Math.log(Math.max(D0, d) / D0) / LN_RATIO)))]! : floor;
    const reach = new Float64Array(DEEPEST + 1);
    for (let level = COARSEST; level <= DEEPEST; level++) { const l = Math.log10(topOf(level)); if (!table) reach[level] = l > floor ? Infinity : 0; else for (let i = 0; i <= STEPS; i++) if (table[i]! <= l) reach[level] = D0 * RATIO ** (i + 1); }
    const g2 = { ...g, far: Math.min(g.far, Math.max(...reach)) }, deepest = (near: number) => { let l = 0; for (let q = COARSEST; q <= DEEPEST; q++) if (reach[q]! > near - slack) l = q; return l; };
    for (const t of this.walk(g2, deepest, make)) {
      const found: Found[] = [];
      const c: Vec3 = [t.corner[0] - g.from[0], t.corner[1] - g.from[1], t.corner[2] - g.from[2]];
      // heaviest first: once one is too light to be seen even at the tile's nearest point, so are the rest
      const lightest = needAt(wide(t.box, 0, g.from).near - slack - familyReach(t.top, 0));
      for (let i = 0; i < t.count; i++) {
        const logM = t.logM[i]!;
        if (logM < lightest) break;
        const m = this.seen(t, i, g.clock, x);
        if (!m || m.z > Z_STOP) continue;
        const px = x[0] + c[0], py = x[1] + c[1], pz = x[2] + c[2], d = Math.sqrt(px * px + py * py + pz * pz);
        // everything of the family lies within its shell of early matter
        const spread = slack + familyReach(10 ** logM, m.D);
        if (d - spread > g.far || d + spread < g.near) continue;
        const least = needAt(d - spread);
        if (logM < least) continue;
        if (minCos > -1 && d > spread && Math.acos(Math.max(-1, Math.min(1, (px * g.axis[0] + py * g.axis[1] + pz * g.axis[2]) / d))) - Math.asin(spread / d) > open) continue;
        const ratio = g.clock.s ? Math.min(1, m.a / g.aCam) : 1, eta = snapOf(m), dim = g.aCam * Math.max(1, g.aCam / m.a);
        for (const l of this.light(t, i, m, eta, Math.max(10 ** least, LEAST[2]!))) {
          const lx = px + l.at[0], ly = py + l.at[1], lz = pz + l.at[2], r = Math.sqrt(lx * lx + ly * ly + lz * lz), close = Math.max(1e-6, r - slack);
          if (r + slack < g.near || close > g.far || !inCone(lx, ly, lz, r, 2 * slack + l.reach, g.axis, minCos, open)) continue;
          const dimmer = judge ? !(judge.of(l.light, 0, ratio * (slack ? 1.0005 : 1), close * dim, m.z) <= judge.cut + (slack ? 0.01 : 0)) : l.halo < leastHalo;
          if (dimmer && !g.trace) continue;
          (dimmer ? g.trace!.missed : found).push({ t, i, l, x: [x[0] + l.at[0], x[1] + l.at[1], x[2] + l.at[2]], eta, z: m.z, a: m.a, rank: 0, order: 0 });
        }
      }
      yield { tile: t, rows: found };
    }
  }
  /** Exact test of candidates, order, and the arrays. */
  private finish(all: Found[], g: Region, judge: Judge | null): FarEntries {
    const found: Found[] = [], open = Math.acos(g.cos);
    const candidates = g.trace ? all.concat(g.trace.missed.splice(0)) : all;
    for (let index = 0; index < candidates.length; index++) {
      const f = candidates[index]!;
      const c = f.t.corner, lx = f.x[0] + (c[0] - g.from[0]), ly = f.x[1] + (c[1] - g.from[1]), lz = f.x[2] + (c[2] - g.from[2]), r = Math.max(1e-6, Math.sqrt(lx * lx + ly * ly + lz * lz));
      if (r < g.near || r > g.far || !inCone(lx, ly, lz, r, f.l.reach + (g.clock.eyeRadiusMpc ?? 0), g.axis, g.cos, open)) continue;
      const rank = judge ? judge.of(f.l.light, 0, g.clock.s ? Math.min(1, f.a / g.aCam) : 1, r * g.aCam * Math.max(1, g.aCam / f.a), f.z) : f.l.halo;
      const order = Math.fround(judge?.flux ? 10 ** (-0.4 * rank) : rank);
      if (judge && !(rank <= judge.cut)) { g.trace?.faint.push({ ...f, rank, order }); continue; }
      if (index < all.length) found.push({ ...f, rank, order });
    }
    // brightest first; ties by name, so the order never depends on how it was found
    found.sort((a, b) => (judge && !judge.flux ? a.order - b.order : b.order - a.order) || a.l.name.hi - b.l.name.hi || a.l.name.lo - b.l.name.lo
      || compareAddress(this.addressOf(a.t, a.i, a.l.slots), this.addressOf(b.t, b.i, b.l.slots)));
    return this.pack(found, judge);
  }
  pack(found: Found[], judge: Judge | null) {
    const e = blank(found.length), view = new DataView(e.gpu), out = new Uint8Array(e.gpu), cell: Vec3 = [0, 0, 0], off: Vec3 = [0, 0, 0];
    e.missing = this.missing;
    found.forEach((f, n) => {
      for (let a = 0; a < 3; a++) { const w = Math.round(f.x[a]!); cell[a] = w + f.t.corner[a]!; off[a] = f.x[a]! - w; }
      out.set(f.l.bytes, n * ENTRY_BYTES);
      placeEntry(view, n * ENTRY_BYTES, cell, off, f.z, judge ? fadeOf(f.rank, judge.cut) : 1);
      e.name[2 * n] = f.l.name.hi; e.name[2 * n + 1] = f.l.name.lo; e.light.set(f.l.light, NB * n);
      e.rank[n] = f.order; e.eta[n] = f.eta; e.offset.set(off, 3 * n); e.velocity.set(f.l.speed, 3 * n);
      const o = 7 * n; e.address[o] = f.t.level; for (let a = 0; a < 3; a++) e.address[o + 1 + a] = f.t.lattice[3 * f.i + a]!;
      e.address[o + 4] = f.t.slot[f.i]!; e.address[o + 5] = f.l.slots[0] ?? -1; e.address[o + 6] = f.l.slots[1] ?? -1;
    });
    return e;
  }
  private last: { key: string; from: Vec3; axis: Vec3; cos: number; aCam: number; all: Found[]; missing: number } | undefined;
  private scaleAt(clock: Clock, p: Place) { const d = Math.hypot(...less(p, clock.origin)); return momentOf(snap(Math.max(60, clock.etaNow - clock.s * d))).a; }

  /** The whole answer at once, for callers in the same thread. After a small move only the candidates of the last answer are looked at. */
  look(c: Cone, max = Infinity): FarEntries {
    const g = this.regionOf(c), judge = judgeOf(c.cut);
    const key = [c.etaNow, c.s, c.eyeRadiusMpc, ...c.origin.cell, ...c.origin.offset, ...c.chi, judge.cut, judge.flux, c.cut.bandWeights, c.share].join(), old = this.last;
    const turned = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    // the opening may close, turn or both, as long as it stays within the wider one
    const near = old && old.key === key && Math.hypot(...g.from.map((v, i) => v - old.from[i]!)) <= SLACK && Math.abs(old.aCam / g.aCam - 1) < 4e-4
      && (old.cos <= -1 || Math.acos(g.cos) + turned(g.axis, old.axis) <= Math.acos(old.cos));
    if (!near || old.missing) {
      const open = Math.acos(g.cos), cos = g.cos <= -1 ? -1 : Math.cos(Math.min(Math.PI, open + Math.min(TURN, Math.max(0.002, open)))), all = this.candidates({ ...g, cos }, judge, c.cut, 0, !c.heldOnly, Math.max(SLACK, c.eyeRadiusMpc ?? 0));
      this.last = { key, from: g.from, axis: g.axis, cos, aCam: g.aCam, all, missing: this.missing };
    }
    this.missing = this.last!.missing;
    const e = this.finish(this.last!.all, g, judge);
    return e.count > max ? slice(e, 0, max) : e;
  }
  private regionOf(c: Cone): Region {
    const l = Math.hypot(...c.axis);
    return { from: mpcOf(c.apex), axis: c.axis.map(v => v / l) as Vec3, cos: c.cosHalf, near: c.chi[0], far: c.chi[1], clock: c, aCam: this.scaleAt(c, c.apex), share: c.share };
  }
  /** Other questions may come between two parts: nothing here is shared with them but the tiles. */
  *stream(c: Cone, trace?: Trace): Generator<FarEntries> {
    const g = { ...this.regionOf(c), trace }, judge = judgeOf(c.cut);
    this.trim();
    try {
      for (const { rows } of this.byTile(g, judge, c.cut, 0, !c.heldOnly, c.eyeRadiusMpc ?? 0)) {
        yield this.finish(rows, g, judge);
        if (!c.heldOnly) this.trim();
      }
    } finally { release(); }
  }
  *haloes(at: Place, radius: number, clock: Clock, least: number, share?: [number, number]): Generator<Haloes> {
    const g: Region = { from: mpcOf(at), axis: [0, 0, 1], cos: -1, near: 0, far: radius, clock, aCam: 1, share }, x: Vec3 = [0, 0, 0];
    this.trim();
    // Level by level. The fields of a level are made anew for the one below it, an eighth more work, and the heavy ones are all there first.
    for (let level = COARSEST; level <= DEEPEST && (level === COARSEST || topOf(level) > least); level++) for (const t of this.walk(g, () => level, true)) {
      if (t.level !== level) continue;
      const cell: number[] = [], offset: number[] = [], name: number[] = [], address: number[] = [], logMass: number[] = [];
      for (let i = 0; i < t.count; i++) {
        // haloes only grow: one too light today was too light before
        if (10 ** t.logM[i]! < least) break;
        const m = this.seen(t, i, clock, x), mass = m && m.z <= Z_STOP ? this.pathOf(t, i).mass(m.z) : 0;
        if (!(mass >= least) || Math.hypot(...x.map((v, a) => v + t.corner[a]! - g.from[a]!)) > radius) continue;
        for (let a = 0; a < 3; a++) { const w = Math.round(x[a]!); cell.push(w + t.corner[a]!); offset.push(x[a]! - w); }
        name.push(t.name[2 * i]!, t.name[2 * i + 1]!); address.push(t.level, t.lattice[3 * i]!, t.lattice[3 * i + 1]!, t.lattice[3 * i + 2]!, t.slot[i]!); logMass.push(Math.log10(mass));
      }
      yield { level, count: logMass.length, name: Uint32Array.from(name), address: Int32Array.from(address), cell: Int32Array.from(cell), offset: Float64Array.from(offset), logMass: Float32Array.from(logMass),
        radius: Float32Array.from(logMass, l => radiusOf(10 ** l) / DENSER) };
    }
    release();
  }
  async *find(c: Cone, max = Infinity): AsyncGenerator<FarEntries> {
    const e = this.look(c, max);
    for (let i = 0; i < Math.max(1, e.count); i += 8192) yield slice(e, i, Math.min(e.count, i + 8192));
  }
  around(at: Place, radius: number, clock: Clock, leastHalo?: number): FarEntries;
  around(at: Place, radius: number, clock: Clock, leastHalo: number, cell: (key: LatticeCell, galaxies: FarEntries) => void): void;
  around(at: Place, radius: number, clock: Clock, leastHalo = 1e10,
    cell?: (key: LatticeCell, galaxies: FarEntries) => void) {
    const g: Region = { from: mpcOf(at), axis: [0, 0, 1], cos: -1, near: 0, far: radius, clock, aCam: 1 }, least = Math.max(leastHalo, LEAST[2]!);
    const rows = this.candidates(g, null, {}, least, true, 0, cell);
    if (!cell) return this.finish(rows, g, null);
  }
  tileRows({ level, cell }: LatticeCell): FarEntries {
    this.trim();
    const x: Vec3 = [0, 0, 0], found: Found[] = [], made = this.web.made;
    const least = webFloor(level), below = level > COARSEST ? webFloor(level - 1) : Infinity;
    for (let from = COARSEST; from <= level; from++) {
      const down = 2 ** (level - from), t = this.hosts(from, cell.map(c => Math.floor(c / down)) as Vec3);
      for (let i = 0; i < t.count; i++) {
        if (10 ** t.logM[i]! < least) break;
        if (cell.some((c, a) => Math.floor(t.lattice[3 * i + a]! * down / TILE) !== c)) continue;
        const m = this.seen(t, i, NOW, x);
        if (!m) continue;
        const eta = snapOf(m);
        for (const l of this.light(t, i, m, eta, least)) {
          if (l.halo < least || from < level && l.halo >= below) continue;
          found.push({ t, i, l, x: [x[0] + l.at[0], x[1] + l.at[1], x[2] + l.at[2]], eta, z: m.z, a: m.a, rank: 0, order: 0 });
        }
      }
    }
    if (this.web.made > made) release();
    return this.finish(found, { from: [0, 0, 0], axis: [0, 0, 1], cos: -1, near: 0, far: Infinity, clock: NOW, aCam: 1 }, null);
  }
  tileStands({ level, cell }: LatticeCell): Float32Array<ArrayBuffer> {
    const each = standsPerOctant(level), out = new Float32Array(24 * each), law = level >= FINEST;
    if (!each) return out;
    const down = two(Math.max(0, level - FINEST)), k = this.web.knot(Math.min(level, FINEST), cell.map(c => Math.floor(c / down)) as Vec3);
    const field = law ? k.calm : k.total, cells = TILE / down / (law ? 2 : 1), wide = tileMpc(level);
    for (let octant = 0, at = 0; octant < 8; octant++) for (let n = 0; n < each; n++, at += 3) {
      const share = standShares(this.seed, { level, cell }, octant, n), [x, y, z] = share.map((v, a) => (v + cell[a]!) * cells) as Vec3;
      for (let a = 0; a < 3; a++) out[at + a] = share[a]! * wide + sample(field, a + 1, x, y, z);
    }
    return out;
  }
  async within(at: Place, radius: number, clock: Clock, leastHalo?: number) { return this.around(at, radius, clock, leastHalo); }
  async *ahead(path: Cone[], max = Infinity): AsyncGenerator<FarEntries & { leg: number }> {
    const had = new Set<string>();
    for (let leg = 0; leg < path.length; leg++) {
      const e = this.look(path[leg]!, max), fresh: number[] = [];
      for (let i = 0; i < e.count; i++) { const k = keyOf(addressRow(e, i)); if (!had.has(k)) { had.add(k); fresh.push(i); } }
      yield { ...pickRows(e, fresh), leg };
    }
  }

  // --- by address -----------------------------------------------------------------
  private hostAt(at: Address): { t: HostTile; i: number } | null {
    at.cell.forEach(cellIndex);
    const t = this.hosts(at.level, at.cell.map(c => Math.floor(c / TILE)) as Vec3);
    for (let i = 0; i < t.count; i++) if (t.slot[i] === at.path[0] && t.lattice[3 * i] === at.cell[0] && t.lattice[3 * i + 1] === at.cell[1] && t.lattice[3 * i + 2] === at.cell[2]) return { t, i };
    return null;
  }
  kinAt(at: Address): { name: Name; path: Path } | null { const h = this.hostAt(at); return h && { name: this.nameOf(h.t, h.i), path: this.pathOf(h.t, h.i) }; }
  recordNow(at: Address, eta: number, follow = false): GalaxyRecord {
    const h = this.hostAt(at);
    if (!h) throw new RangeError('No halo at that address');
    const { t, i } = h, e = snap(eta), m = momentOf(e), path = this.pathOf(t, i), q = memberAt(this.nameOf(t, i), path, at.path.slice(1), m, follow);
    if (!q) throw new RangeError('No such member');
    const g = this.edited(recordOf(q, m), t, i, q.slots);
    if (!g) throw new RangeError('Hidden by an edit');
    const x: Vec3 = [0, 0, 0];
    this.seen(t, i, { etaNow: e, s: 0, origin: NOW.origin }, x);
    const cell: Vec3 = [0, 0, 0], offset: Vec3 = [0, 0, 0];
    for (let a = 0; a < 3; a++) { const v = x[a]! + q.at[a]!, w = Math.round(v); cell[a] = w + t.corner[a]!; offset[a] = (v - w) * PC; }
    return { galaxy: g, address: this.addressOf(t, i, q.slots), place: { cell, offset }, velocity: this.speedOf(q, m, this.velocity(t, i, m)), axis: axisOf(q.name), turn: turnOf(q.name), eta: e, ...beyond(g) };
  }
  async record(at: Address, eta: number, follow = false, origin?: Place) {
    if (!origin) return this.recordNow(at, eta, follow);
    const h = this.hostAt(at);
    if (!h) throw new RangeError('No halo at that address');
    const emission = this.seen(h.t, h.i, { etaNow: eta, s: 1, origin }, [0, 0, 0]);
    if (!emission) throw new RangeError('Beyond the light cone');
    return this.recordNow(at, snapOf(emission), follow);
  }
  async pair(at: Address, eta = ETA_NOW): Promise<Pair | null> {
    const h = this.hostAt(at);
    if (!h) return null;
    const m = momentOf(snap(eta)), all = family(this.nameOf(h.t, h.i), this.pathOf(h.t, h.i), m, LEAST[2]!), mine = at.path.slice(1), key = mine.join();
    // its own fall into its host, or the next to fall into it
    let best: Member | undefined, other: number[] = mine.slice(0, -1);
    if (mine.length) best = all.find(q => q.slots.join() === key);
    else for (const q of all) if (q.slots.length === 1 && q.from!.ratio > 0.05 && (!best || q.from!.merges < best.from!.merges)) { best = q; other = q.slots; }
    if (!best?.from) return null;
    const a = best.from, span = Math.min(a.merges) - m.t, orbitNow = new Float32Array(96);
    for (let i = 0; i < 32; i++) { const t = m.t + span * i / 31, z = zAtAge(t); orbitNow.set(orbit(a, best.into!, { ...momentAt(z), t }), 3 * i); }
    return { other: { ...at, path: [at.path[0]!, ...other] }, ratio: a.ratio, etaMerge: a.merges > FURTHEST_GYR ? Infinity : etaOf(zAtAge(a.merges)), orbit: orbitNow };
  }
  async locate(name: Name, hint?: LatticeCell): Promise<Address | null> {
    const look = (t: HostTile): Address | null => {
      for (let i = 0; i < t.count; i++) if (t.name[2 * i] === name.hi && t.name[2 * i + 1] === name.lo) return this.addressOf(t, i, []);
      for (const [i, f] of this.families.get(t) ?? []) for (const l of f.lit) if (l.name.hi === name.hi && l.name.lo === name.lo) return this.addressOf(t, i, l.slots);
      return null;
    };
    for (const t of this.tiles.values()) { const a = look(t); if (a) return a; }
    if (!hint) return null;
    const t = this.hosts(hint.level, hint.cell), a = look(t);
    if (a) return a;
    for (let i = 0; i < t.count; i++) for (const q of family(this.nameOf(t, i), this.pathOf(t, i), momentOf(ETA_NOW), LEAST[2]!)) if (q.name.hi === name.hi && q.name.lo === name.lo) return this.addressOf(t, i, q.slots);
    return null;
  }
  edits(list: Edit[]) { this.changes = new Map(list.map(e => [keyOf(e.at), e])); this.families.clear(); this.litBytes = 0; this.last = undefined; }

  // --- matter -----------------------------------------------------------------------
  /** Matter over the mean at a place, smoothed over about 4 Mpc: how much the early matter now there was squeezed. */
  densityAt(x: Vec3, D = 1, tile?: PullTile): number { return this.squeezed(x, D, tile).density; }
  /** Density, and the change of length along the three axes of the squeezing, least first. */
  squeezed(x: Vec3, D = 1, tile: PullTile = cell => this.web.knot(TIDE, cell).total) {
    return squeeze(tile, x, D);
  }
  shapeAt(x: Vec3, D = 1, tile?: PullTile) { return this.squeezed(x, D, tile).shape; }
  async density(key: LatticeCell, eta: number) {
    const h = spacing(key.level), D = momentOf(snap(eta)).D, out = new Float32Array(TILE ** 3), step = key.level > 8 ? 4 : key.level === 8 ? 2 : 1, n = TILE / step;
    // finer tiles than the smoothing are filled in blocks
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const v = this.densityAt([i, j, k].map((c, a) => (key.cell[a]! * TILE + (c + 0.5) * step) * h) as Vec3, D);
      for (let a = 0; a < step; a++) for (let b = 0; b < step; b++) out.fill(v, ((i * step + a) * TILE + j * step + b) * TILE + k * step, ((i * step + a) * TILE + j * step + b) * TILE + (k + 1) * step);
    }
    return out;
  }
  private census?: SkyMean;
  private get sky() { return this.census ??= new SkyMean(this.o.causes); }
  sampleAt(k: number) { return this.sky.sampleAt(k, this.seed); }
  mean(cut: Cut, distance?: number) { return this.sky.mean(cut, this.seed, distance); }

  // --- search by properties ------------------------------------------------------------
  async pick(wish: Wish, near: Place = NOW.origin): Promise<Address> { const a = this.search(wish, near, 1)[0]; if (!a) throw new RangeError('Nothing like that within reach'); return a; }
  /** Nearest galaxies that keep a wish, in shells outwards. */
  search(w: Wish, near: Place, many: number): Address[] {
    const eta = snap(w.eta ?? ETA_NOW), m = momentOf(eta), clock: Clock = { etaNow: eta, s: 0, origin: NOW.origin }, reach = w.reach ?? 400, out: Address[] = [], from = mpcOf(near);
    const inside = (v: number, r?: [number, number]) => !r || (v >= r[0] && v <= r[1]);
    const least = w.logHalo ? 10 ** w.logHalo[0] : w.logStars ? 10 ** Math.max(9.7, Math.min(12, w.logStars[0] / 1.9 + 5.9)) : 10 ** 11, hostLeast = w.logHost && !w.satellite ? Math.max(least, 10 ** w.logHost[0]) : least;
    const x: Vec3 = [0, 0, 0];
    for (let inner = 0, outer = 24; inner < reach && out.length < many; inner = outer, outer *= 1.6) {
      const g: Region = { from, axis: [0, 0, 1], cos: -1, near: 0, far: Math.min(outer, reach), clock, aCam: 1 }, rows: { t: HostTile; i: number; d: number; x: Vec3 }[] = [];
      const deepest = () => { let l = COARSEST; while (l < DEEPEST && topOf(l + 1) > (w.logHost ? 10 ** w.logHost[0] : hostLeast)) l++; return l; };
      this.trim();
      for (const t of this.walk(g, deepest, true)) for (let i = 0; i < t.count; i++) {
        this.seen(t, i, clock, x);
        const at = x.map((v, a) => v + t.corner[a]!) as Vec3, d = Math.hypot(...at.map((v, a) => v - from[a]!));
        if (d >= inner && d < Math.min(outer, reach) && 10 ** t.logM[i]! >= hostLeast && inside(Math.log10(this.pathOf(t, i).mass(m.z)), w.logHost)) rows.push({ t, i, d, x: at });
      }
      rows.sort((a, b) => a.d - b.d);
      for (const r of rows) {
        if (out.length >= many) break;
        if (w.density && !inside(this.densityAt(r.x, m.D), w.density)) continue;
        if (w.shape && this.shapeAt(r.x, m.D) !== w.shape) continue;
        if (w.near) {
          let closest = Infinity;
          const e = this.around(placeOf(r.x), w.near.within[1], clock, 10 ** w.near.logMass);
          for (let i = 0; i < e.count; i++) if (e.address[7 * i + 5] === -1 && compareAddress(addressRow(e, i), this.addressOf(r.t, r.i, [])) !== 0) closest = Math.min(closest, this.distanceTo(e, i, r.x));
          if (!inside(closest, w.near.within)) continue;
        }
        if (w.company) {
          const e = this.around(placeOf(r.x), 1, clock, 1e11);
          let n = 0;
          for (let i = 0; i < e.count; i++) if (this.starsOf(e, i) > 1e10) n++;
          if (!inside(n - 1, w.company)) continue;
        }
        for (const q of w.satellite === undefined || w.satellite ? family(this.nameOf(r.t, r.i), this.pathOf(r.t, r.i), m, least) : [{ name: this.nameOf(r.t, r.i), path: this.pathOf(r.t, r.i), slots: [], at: [0, 0, 0] as Vec3 } as Member]) {
          if (w.satellite && !(q.from && q.from.t <= m.t)) continue;
          const h = recordOf(q, m);
          if (inside(Math.log10(h.stars), w.logStars) && inside(Math.log10(h.halo), w.logHalo) && (!w.kinds || w.kinds.includes(h.kind)) && (w.bar === undefined || w.bar === h.bar > 0.35) && (w.merging === undefined || w.merging === (h.disturbed > 0.5))) { out.push(this.addressOf(r.t, r.i, q.slots)); break; }
        }
      }
    }
    return out;
  }
  private distanceTo(e: FarEntries, i: number, x: Vec3) { const v = new DataView(e.gpu); return Math.hypot(...x.map((q, a) => v.getInt32(i * ENTRY_BYTES + 4 * a, true) + e.offset[3 * i + a]! - q)); }
  /** Stars of an entry, from its record. */
  private starsOf(e: FarEntries, i: number) { return this.recordNow(addressRow(e, i), e.eta[i]!).galaxy.stars; }

  // --- tiles in and out -------------------------------------------------------------------
  async tile(key: LatticeCell): Promise<HaloTile> {
    const t = this.hosts(key.level, key.cell), n = t.count, cell = new Int32Array(3 * n), offset = new Float32Array(3 * n), growthPath = new Float32Array(n * KNOTS.length), bound = new Float32Array(KNOTS.length), top = new Float64Array(NB);
    for (let i = 0; i < 3 * n; i++) { const w = Math.round(t.at[i]!); cell[i] = cellIndex(w + t.corner[i % 3]!); offset[i] = t.at[i]! - w; }
    for (let i = 0; i < n; i++) { const p = this.pathOf(t, i); for (let k = 0; k < KNOTS.length; k++) growthPath[i * KNOTS.length + k] = Math.log10(p.mass(KNOTS[k]!)); }
    if (n) for (let k = 0; k < KNOTS.length; k++) for (const fell of [false, true]) { mostLight(t.logM[0]!, KNOTS[k]!, fell, top); for (const v of top) bound[k] = Math.max(bound[k]!, v); }
    return { key, count: n, name: t.name.slice(), cell, offset, psi1: t.pull.slice(), psi2: t.pull2.slice(), born: t.born.slice(), ends: new Float32Array(n).fill(9), parent: new Int32Array(n).fill(-1), growthPath, slot: t.slot.slice(), lattice: t.lattice.slice(), box: t.box.slice(), bound };
  }
  save(): ArrayBuffer {
    const head: unknown[] = [], parts: Uint8Array[] = [];
    for (const t of this.tiles.values()) { head.push([t.level, t.cell, t.count, t.top, t.below ? 1 : 0]); for (const a of [t.at, t.box, t.below, t.name, t.pull, t.pull2, t.logM, t.speed, t.born, t.lattice, t.slot]) if (a) parts.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); }
    const h = new TextEncoder().encode(JSON.stringify([1, this.seed, head])), size = parts.reduce((s, p) => s + p.length, 4 + h.length), out = new Uint8Array(size);
    new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4);
    let o = 4 + h.length;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out.buffer;
  }
  load(saved: ArrayBuffer) {
    const n = new DataView(saved).getUint32(0, true), [version, seed, head] = JSON.parse(new TextDecoder().decode(new Uint8Array(saved, 4, n))) as [number, number, [number, Vec3, number, number, number][]];
    if (version !== 1 || seed !== this.seed) throw new RangeError('Saved from another universe');
    let o = 4 + n;
    const take = <T>(Make: { new(b: ArrayBuffer): T; BYTES_PER_ELEMENT: number }, count: number) => { const b = saved.slice(o, o += count * Make.BYTES_PER_ELEMENT); return new Make(b); };
    for (const [level, cell, count, top, has] of head) {
      checkTile(cell, spacing(level));
      const at = take(Float64Array, 3 * count), box = take(Float64Array, 6), below = has ? take(Float64Array, 48 * SUBS) : undefined, name = take(Uint32Array, 2 * count), pull = take(Float32Array, 3 * count), pull2 = take(Float32Array, 3 * count);
      const t: HostTile = { level, cell, corner: cell.map(c => c * spacing(level) * TILE) as Vec3, count, at, box, below, name, pull, pull2, logM: take(Float32Array, count), speed: take(Float32Array, count), born: take(Float32Array, count), lattice: take(Int32Array, 3 * count), slot: take(Uint8Array, count), top };
      const k = `${level}/${cell[0]}/${cell[1]}/${cell[2]}`;
      if (!this.tiles.has(k)) { this.tiles.set(k, t); this.hostBytes += hostBytes(t); }
    }
  }
  cost() { return { bytes: this.hostBytes + this.litBytes + this.web.bytes, tiles: this.web.made, seconds: this.web.seconds }; }
  /** Drop the fields and lights, keep the haloes: for timing. */
  forget(all = false) { this.last = undefined; this.web.forget(); this.families.clear(); this.litBytes = 0; if (all) { this.tiles.clear(); this.hostBytes = 0; } }
}

// source: hosts.ts, level 9's peaks begin at 2.6e12 Suns, each coarser level at 8 times that; below, the law's least masses
export const webFloor = (level: number) => level <= FINEST ? 2.6e12 * 8 ** (FINEST - level) : LEAST[level - FINEST - 1]!;
export function webTileOf({ level: from, cell }: Pick<Address, 'level' | 'cell'>, haloMassSun: number): LatticeCell {
  let level = from;
  while (level < DEEPEST && haloMassSun < webFloor(level)) level++;
  return { level, cell: cell.map(c => Math.floor(c * 2 ** (level - from) / TILE)) as Vec3 };
}

const growths = new WeakMap<Moment, number>();
const growth2At = (m: Moment) => { let v = growths.get(m); if (v === undefined) growths.set(m, v = growth2(m.z)); return v; };
const etas = new WeakMap<Moment, number>();
const snapOf = (m: Moment) => { let v = etas.get(m); if (v === undefined) etas.set(m, v = snap(etaOf(m.z))); return v; };
export const openCatalogue = (o: Options = {}) => new Sky(o);
export { lightAt };
