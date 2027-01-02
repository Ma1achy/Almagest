import { requireCatalogueWork } from './access';
import { noteFault } from '../../core/workers/spawn';
import { restoreTiles } from './restore';
import { broken, failed, succeeded, type Result } from '../../core/result';
import { acos, asin, cos as cosine, exp, hypot, log, log10, pow10, two, whole } from '../../core/math/det';
import { blank, pickRows, slice } from './entries';
export { pickRows } from './entries';
import { addressRow, cellIndex, type CellFault, checkTile, compareAddress, keyOf } from '../rows';
export { addressRow, keyOf } from '../rows';
import { mpcOf, PC_PER_MPC, placeOf } from './place';
export { mpcOf, placeOf } from './place';
import { catalogueKey } from './key';
import { judgeOf, SkyMean, Z_STOP, type Judge } from '../sky/mean';
import type { Name } from '../census/chance';
import { FURTHEST_GYR } from '../time/limit';
import { catalogueCosmology, CatalogueEpochs, type CatalogueCauses } from './cosmology';
import { MYR_PER_KPC_PER_KMS } from '../../core/physics/dynamics/units';
import { defaultCosmology } from '../../core/physics/cosmology';
import { mayFormBar, type Galaxy, type Path } from '../census/galaxy';
import { BAND_NAMES, BAND_COUNT } from '../census/starlight';
import { mostLight } from '../address/bounds';
import { COARSEST, sample, spacing, TIDE } from '../address/field';
import { squeeze, type PullTile } from '../web/squeeze';
import { DEEPEST, hostBytes, lawHosts, LAW_LEVELS, LEAST, peakHosts, pathFor, shortOf, SUBS, type HostTile } from './hosts';
import { ENTRY_BYTES, KNOTS, TILE, type Address, type RecordFault, type PickFault, type Catalogue, type Clock, type Cone, type Cut, type Edit, type FarEntries, type GalaxyRecord, type Haloes, type HaloTile, type LatticeCell, type Pair, type Place, type Vec3, type Wish } from '../interface';
import { atLimit as fadeOf } from '../units';
import { axisOf, beyond, lightAt, packEntry, placeEntry, recordOf, turnOf } from '../time/light';
import { family, memberAt, momentAt, orbit, type Member, type Moment } from './members';
import { release } from '../kernels';
import { massOfRung } from '../web/peaks';
import { standShares, standsPerOctant, tileMpc, type Stood } from '../web/stands';
import type { Now } from '../time/now';
import { FINEST, Web } from '../web/tree';
import { contains, GALAXY_REACH_MPC, inclinationTo, rankGalaxies, type GalaxyBatch, type GalaxyCandidate, type GalaxyMatch, type GalaxySearch } from './search';

const cosmos = defaultCosmology();

const FAR_PULL_MPC = 32;
const less = (a: Place, b: Place): Vec3 => [0, 1, 2].map(i => a.cell[i]! - b.cell[i]! + (a.offset[i]! - b.offset[i]!) / PC_PER_MPC) as Vec3;
export const NOW: Clock = { etaNow: cosmos.etaNowMpc, s: 0, origin: { cell: [0, 0, 0], offset: [0, 0, 0] } };

const topOf = (level: number) => level <= COARSEST ? 6e15 : level <= FINEST ? massOfRung(level, 2) * 3.2 : level === FINEST + 1 ? 1.6e13 : LEAST[level - FINEST - 2]!;

interface Lit { slots: number[]; name: Name; kind: Galaxy['kind']; at: Vec3; speed: Vec3; halo: number; light: Float32Array; bytes: Uint8Array; stars: number; reachMpc: number }
interface Family { eta: number; least: number; lit: Lit[] }

function placeOfMember(tile: HostTile, atMpc: Vec3, member: Member): Place {
  const cell: Vec3 = [0, 0, 0], offset: Vec3 = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const mpc = atMpc[axis]! + member.at[axis]!, wholeMpc = Math.round(mpc);
    cell[axis] = wholeMpc + tile.corner[axis]!;
    offset[axis] = (mpc - wholeMpc) * PC_PER_MPC;
  }
  return { cell, offset };
}

const part = (level: number, c: Vec3, n: number) => { const d = two(Math.max(0, level - TIDE)), [x, y, z] = c.map(v => Math.floor(v / d)) as Vec3; return (((x * 5 + y * 3 + z + (level < TIDE ? 1 : 0)) % n) + n) % n; };

interface Region {
    from: Vec3; axis: Vec3; cos: number; near: number; far: number;
  clock: Clock & Pick<Cone, 'eyeRadiusMpc'>; aCam: number; share?: [number, number]; trace?: Trace;
}
const wide = (box: ArrayLike<number>, o: number, from: Vec3) => {
  let near = 0, r = 0;
  const c: Vec3 = [0, 0, 0];
  for (let a = 0; a < 3; a++) { const lo = box[o + a]! - from[a]!, hi = box[o + a + 3]! - from[a]!, h = (hi - lo) / 2; c[a] = (lo + hi) / 2; r += h * h; const d = lo > 0 ? lo : hi < 0 ? -hi : 0; near += d * d; }
  return { near: Math.sqrt(near), mid: c, radius: Math.sqrt(r) };
};
function meets(g: Region, box: ArrayLike<number>, o: number, more: number) {
  if (!(box[o]! <= box[o + 3]!)) return false;
  const w = wide(box, o, g.from), R = w.radius + more, d = hypot(...w.mid);
  if (w.near - more > g.far || d + R < g.near) return false;
  if (g.cos <= -1 || d <= R) return true;
  const angle = acos(Math.max(-1, Math.min(1, (w.mid[0] * g.axis[0] + w.mid[1] * g.axis[1] + w.mid[2] * g.axis[2]) / d)));
  return angle - asin(R / d) <= acos(g.cos);
}

export interface Found { t: HostTile; i: number; l: Lit; x: Vec3; eta: number; z: number; a: number; rank: number; order: number }
export const LIT_BYTES = 260;
export interface Trace { asked: Map<string, LatticeCell>; made: Set<string>; late: Set<string>; missed: Found[]; faint: Found[] }
const REACH_OF_LIGHT = 6;
const inCone = (px: number, py: number, pz: number, r: number, size: number, axis: Vec3, cos: number, open: number) => {
  if (cos <= -1 || r <= size) return true;
  const c = (px * axis[0] + py * axis[1] + pz * axis[2]) / r;
  return c >= cos || acos(Math.max(-1, c)) - asin(size / r) <= open;
};
const STEPS = 180, D0_MPC = 0.01, LN_RATIO = log(1.5e6) / STEPS, RATIO = exp(LN_RATIO);
const shellMpc = Array.from({ length: STEPS + 2 }, (_, i) => D0_MPC * whole(RATIO, i));
const SLACK_MPC = 0.25, TURN_RAD = 0.05;

export interface Options { seed?: number; causes?: CatalogueCauses;   hostRoom?: number; fieldRoom?: number; fieldMade?: () => void }

export class Sky implements Catalogue {
  readonly law;
  private readonly epochs: CatalogueEpochs;
  get cosmology() { return this.epochs.view; }
  readonly web: Web;
  readonly key: string;
  readonly tiles = new Map<string, HostTile>();
  readonly families = new Map<HostTile, Map<number, Family>>();
  private hostBytes = 0; private litBytes = 0;
  private changes = new Map<string, Edit>();
  private readonly seed: number; private readonly room: number;
  private missing = 0;
  constructor(private readonly o: Options = {}) {
    this.seed = o.seed ?? 1;
    this.room = o.hostRoom ?? 26e6;
    this.web = new Web(this.seed, o.fieldRoom ?? 30e6, o.fieldMade);
    this.law = catalogueCosmology(o.causes);
    this.epochs = new CatalogueEpochs(this.law);
    this.key = catalogueKey(this.seed, o.causes);
  }

  private familyReachMpc(mass: number, growth: number) { return 1.5 + this.law.radiusMpc(mass) * 1.3 * Math.max(0.08, 1 - growth); }

  knot(level: number, cell: Vec3) { return this.web.knot(level, cell); }
  hosts(level: number, cell: Vec3): Result<HostTile, CellFault> {
    requireCatalogueWork();
    const k = `${level}/${cell[0]}/${cell[1]}/${cell[2]}`, old = this.tiles.get(k);
    if (old) return succeeded(old);
    const checked = checkTile(cell, spacing(level));
    if (!checked.ok) return checked;
    const under = (c: Vec3, by: number) => c.map(v => Math.floor(v / by)) as Vec3;
    const t = level <= FINEST ? peakHosts(this.web.knot(level, cell), this.seed, this.law) : lawHosts(this.web.knot(FINEST, under(cell, two(level - FINEST))), level, cell, this.seed, this.law);
    this.tiles.set(k, t); this.hostBytes += hostBytes(t);
    return succeeded(t);
  }
  hostsOf(at: Address): Result<HostTile, RecordFault> {
    const host = this.hostAt(at);
    return host.ok ? succeeded(host.value.t) : host;
  }
  holdHosts(t: HostTile) {
    const k = `${t.level}/${t.cell[0]}/${t.cell[1]}/${t.cell[2]}`;
    if (this.tiles.has(k)) return;
    this.tiles.set(k, t);
    this.hostBytes += hostBytes(t);
  }
  private trim() {
    if (this.litBytes > this.room / 2) { this.families.clear(); this.litBytes = 0; }
    for (const [k, t] of this.tiles) { if (this.hostBytes + this.litBytes <= this.room) break; this.tiles.delete(k); this.families.delete(t); this.hostBytes -= hostBytes(t); }
  }
  private touch(k: string, t: HostTile) { this.tiles.delete(k); this.tiles.set(k, t); }

  private walk(g: Region, deepest: (near: number) => number, make: boolean): Generator<HostTile>;
  private walk(g: Region, deepest: (near: number) => number, make: boolean, search: true): Generator<HostTile | CellFault | undefined>;
  private *walk(g: Region, deepest: (near: number) => number, make: boolean, search = false): Generator<HostTile | CellFault | undefined> {
    for (const x of g.from) for (const edge of [x - g.far, x + g.far]) {
      const valid = cellIndex(Math.floor(edge / spacing(DEEPEST)));
      if (!valid.ok) {
        if (search) yield valid.error;
        else noteFault(valid.error.message, String(valid.error.index));
        return;
      }
    }
    const h = spacing(COARSEST) * TILE, reach = g.far + FAR_PULL_MPC, lo = g.from.map(v => Math.floor((v - reach) / h)), hi = g.from.map(v => Math.floor((v + reach) / h));
    const box = new Float64Array(6), stack: [number, Vec3][] = [];
    const more = (level: number, near: number) => this.familyReachMpc(topOf(level), this.law.growth(this.zNear(g, near)));
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
      const c: Vec3 = [x, y, z];
      for (let a = 0; a < 3; a++) { box[a] = c[a]! * h - FAR_PULL_MPC; box[a + 3] = (c[a]! + 1) * h + FAR_PULL_MPC; }
      if (meets(g, box, 0, 0) && deepest(wide(box, 0, g.from).near) >= COARSEST) stack.push([COARSEST, c]);
    }
    stack.sort((a, b) => hypot(...b[1].map((v, i) => (v + 0.5) * h - g.from[i]!)) - hypot(...a[1].map((v, i) => (v + 0.5) * h - g.from[i]!)));
    while (stack.length) {
      const [level, cell] = stack.pop()!, k = `${level}/${cell[0]}/${cell[1]}/${cell[2]}`;
      g.trace?.asked.set(k, { level, cell });
      let t = this.tiles.get(k);
      if (t) this.touch(k, t);
      else if (make) {
        const tile = this.hosts(level, cell);
        if (!tile.ok) {
          if (search) yield tile.error;
          else noteFault(tile.error.message, k);
          continue;
        }
        t = tile.value; g.trace?.made.add(k);
      }
      else { this.missing++; g.trace?.late.add(k); continue; }
      const mine = !g.share || part(level, cell, g.share[1]) === g.share[0];
      if (mine && t.count && meets(g, t.box, 0, more(level, wide(t.box, 0, g.from).near))) yield t;
      else if (search) yield undefined;
      if (level === DEEPEST) continue;
      const nearer: { child: Vec3; nearMpc: number }[] | undefined = search ? [] : undefined;
      for (let o = 7; o >= 0; o--) {
        const child: Vec3 = [2 * cell[0] + ((o >> 2) & 1), 2 * cell[1] + ((o >> 1) & 1), 2 * cell[2] + (o & 1)];
        if (g.share && level + 1 >= TIDE && part(level + 1, child, g.share[1]) !== g.share[0]) continue;
        for (let s = 0; s < SUBS; s++) {
          const q = 6 * (o * SUBS + s), near = wide(t.below!, q, g.from).near, m = more(level + 1, near);
          if (deepest(Math.max(0, near - m)) > level && meets(g, t.below!, q, m)) {
            if (nearer) nearer.push({ child, nearMpc: Math.max(0, near - m) });
            else stack.push([level + 1, child]);
            break;
          }
        }
      }
      if (nearer) for (const { child } of nearer.sort((a, b) => b.nearMpc - a.nearMpc)) stack.push([level + 1, child]);
    }
  }
  private zNear(g: Region, near: number) {
    if (!g.clock.s) return this.zAt(g.clock.etaNow);
    const o = less(g.clock.origin, placeOf(g.from)), d = hypot(...o);
    return this.zAt(g.clock.etaNow - g.clock.s * Math.max(0, d < 1e-6 ? near : near - d > 0 ? near - d : 0));
  }
  private zAt(eta: number) { return this.epochs.at(this.epochs.grid(Math.max(60, eta))).z; }

  private seen(t: HostTile, i: number, clock: Clock, outMpc: Vec3): Moment | null {
    let m = this.epochs.at(this.epochs.grid(clock.etaNow)), eta = clock.etaNow;
    const o = clock.s ? less(clock.origin, { cell: t.corner, offset: [0, 0, 0] }) : null;
    for (let pass = 0; ; pass++) {
      const u = m.D - 1, v = this.epochs.displacement(m);
      for (let a = 0; a < 3; a++) outMpc[a] = t.at[3 * i + a]! + t.pull[3 * i + a]! * u + t.pull2[3 * i + a]! * v;
      if (!o || pass === 3) break;
      eta = clock.etaNow - clock.s * hypot(outMpc[0] - o[0], outMpc[1] - o[1], outMpc[2] - o[2]);
      if (eta < 60) return null;
      const next = this.epochs.at(this.epochs.grid(eta));
      if (next === m) break;
      m = next;
    }
    return m;
  }
  private pathOf(t: HostTile, i: number): Path { return pathFor(t.logM[i]!, t.speed[i]!, this.o.causes); }
  private nameOf(t: HostTile, i: number): Name { return { hi: t.name[2 * i]!, lo: t.name[2 * i + 1]! }; }
  private addressOf(t: HostTile, i: number, slots: number[]): Address { return { level: t.level, cell: [t.lattice[3 * i]!, t.lattice[3 * i + 1]!, t.lattice[3 * i + 2]!], path: [t.slot[i]!, ...slots] }; }
  private velocity(t: HostTile, i: number, m: Moment): Vec3 {
    // source: peculiar velocity a dD/dt = a H dD/d ln a, km/s for comoving displacements in Mpc.
    const k = m.a * this.law.hubbleKmSPerMpc * this.law.expansion(m.z);
    const d1 = this.law.growthSlope(m.z), d2 = this.law.growth2Slope(m.z);
    return [0, 1, 2].map(a => k * (t.pull[3 * i + a]! * d1 + t.pull2[3 * i + a]! * d2)) as Vec3;
  }
  private light(t: HostTile, i: number, m: Moment, eta: number, least: number): Lit[] {
    let kept = this.families.get(t);
    if (!kept) this.families.set(t, kept = new Map());
    const old = kept.get(i);
    if (old && old.eta === eta && old.least <= least) return old.lit;
    const name = this.nameOf(t, i), path = this.pathOf(t, i), base = this.velocity(t, i, m), lit: Lit[] = [];
    const known = new Map<string, Lit>(old && old.eta === eta ? old.lit.map(l => [l.slots.join(), l]) : []);
    for (const q of family(name, path, m, least, 1, this.law)) {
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
    return { slots: q.slots, name: q.name, kind: g.kind, at: q.at, speed: this.speedOf(q, m, base), halo: q.from ? q.from.halo : g.halo, light, bytes, stars: g.stars, reachMpc: REACH_OF_LIGHT * g.radius * (1 + g.z) / 1000 };
  }
  private speedOf(q: Member, m: Moment, base: Vec3): Vec3 {
    if (!q.from) return base;
    const dtGyr = Math.min(0.002, m.t / 2), earlier = momentAt(this.law.redshiftAtAgeGyr(m.t - dtGyr), this.law);
    const a = orbit(q.from, q.into!, m, this.law), b = orbit(q.from, q.into!, earlier, this.law);
    return base.map((v, c) => v + (a[c]! - b[c]!) / dtGyr * MYR_PER_KPC_PER_KMS * m.a) as Vec3;
  }
  private edited(g: Galaxy, t: HostTile, i: number, slots: number[]): Galaxy | null {
    if (!this.changes.size) return g;
    const e = this.changes.get(keyOf(this.addressOf(t, i, slots)));
    return !e ? g : e.hide ? null : { ...g, ...e.set };
  }

  private need: { key: string; table: Float64Array } | undefined;
  private needFor(g: Region, judge: Judge, cut: Cut): Float64Array {
    const off = g.clock.s ? Math.ceil(hypot(...less(g.clock.origin, placeOf(g.from)))) : 0;
    const key = [off, g.clock.etaNow, g.clock.s, g.aCam, judge.cut, judge.flux, cut.bandWeights].join();
    if (this.need?.key === key) return this.need.table;
    const table = new Float64Array(STEPS + 1), top = new Float64Array(BAND_COUNT), aCam = g.aCam;
    for (let i = 0; i <= STEPS; i++) {
      const d = shellMpc[i]!, d1 = shellMpc[i + 1]!, near = off > d1 ? off - d1 - 1 : off ? Math.max(0, d - off) : d, far = d1 + off;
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
  private candidates(g: Region, judge: Judge | null, cut: Cut, leastHalo: number, make: boolean, slackMpc: number,
    cell?: (key: LatticeCell, galaxies: FarEntries) => void): Found[] {
    this.trim(); this.missing = 0;
    const madeBefore = this.web.made, found: Found[] = [];
    try {
      for (const { tile, rows } of this.byTile(g, judge, cut, leastHalo, make, slackMpc)) {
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
  private *byTile(g: Region, judge: Judge | null, cut: Cut, leastHalo: number, make: boolean, slack: number) {
    const x: Vec3 = [0, 0, 0], minCos = g.cos, open = acos(minCos), floor = log10(Math.max(1, leastHalo));
    const table = judge ? this.needFor(g, judge, cut) : null;
    const needAt = (d: number) => table ? table[Math.max(0, Math.min(STEPS, Math.floor(log(Math.max(D0_MPC, d) / D0_MPC) / LN_RATIO)))]! : floor;
    const reach = new Float64Array(DEEPEST + 1);
    for (let level = COARSEST; level <= DEEPEST; level++) { const l = log10(topOf(level)); if (!table) reach[level] = l > floor ? Infinity : 0; else for (let i = 0; i <= STEPS; i++) if (table[i]! <= l) reach[level] = shellMpc[i + 1]!; }
    const g2 = { ...g, far: Math.min(g.far, Math.max(...reach)) }, deepest = (near: number) => { let l = 0; for (let q = COARSEST; q <= DEEPEST; q++) if (reach[q]! > near - slack) l = q; return l; };
    for (const t of this.walk(g2, deepest, make)) {
      const found: Found[] = [];
      const c: Vec3 = [t.corner[0] - g.from[0], t.corner[1] - g.from[1], t.corner[2] - g.from[2]];
      const lightest = needAt(wide(t.box, 0, g.from).near - slack - this.familyReachMpc(t.top, 0));
      for (let i = 0; i < t.count; i++) {
        const logM = t.logM[i]!;
        if (logM < lightest) break;
        const m = this.seen(t, i, g.clock, x);
        if (!m || m.z > Z_STOP) continue;
        const px = x[0] + c[0], py = x[1] + c[1], pz = x[2] + c[2], d = Math.sqrt(px * px + py * py + pz * pz);
        const spread = slack + this.familyReachMpc(pow10(logM), m.D);
        if (d - spread > g.far || d + spread < g.near) continue;
        const least = needAt(d - spread);
        if (logM < least) continue;
        if (minCos > -1 && d > spread && acos(Math.max(-1, Math.min(1, (px * g.axis[0] + py * g.axis[1] + pz * g.axis[2]) / d))) - asin(spread / d) > open) continue;
        const ratio = g.clock.s ? Math.min(1, m.a / g.aCam) : 1, eta = this.epochs.etaOf(m), dim = g.aCam * Math.max(1, g.aCam / m.a);
        for (const l of this.light(t, i, m, eta, Math.max(pow10(least), LEAST[2]!))) {
          const lx = px + l.at[0], ly = py + l.at[1], lz = pz + l.at[2], r = Math.sqrt(lx * lx + ly * ly + lz * lz), close = Math.max(1e-6, r - slack);
          if (r + slack < g.near || close > g.far || !inCone(lx, ly, lz, r, 2 * slack + l.reachMpc, g.axis, minCos, open)) continue;
          const dimmer = judge ? !(judge.of(l.light, 0, ratio * (slack ? 1.0005 : 1), close * dim, m.z) <= judge.cut + (slack ? 0.01 : 0)) : l.halo < leastHalo;
          if (dimmer && !g.trace) continue;
          (dimmer ? g.trace!.missed : found).push({ t, i, l, x: [x[0] + l.at[0], x[1] + l.at[1], x[2] + l.at[2]], eta, z: m.z, a: m.a, rank: 0, order: 0 });
        }
      }
      yield { tile: t, rows: found };
    }
  }
  private finish(all: Found[], g: Region, judge: Judge | null): FarEntries {
    const found: Found[] = [], open = acos(g.cos);
    const candidates = g.trace ? all.concat(g.trace.missed.splice(0)) : all;
    for (let index = 0; index < candidates.length; index++) {
      const f = candidates[index]!;
      const c = f.t.corner, lx = f.x[0] + (c[0] - g.from[0]), ly = f.x[1] + (c[1] - g.from[1]), lz = f.x[2] + (c[2] - g.from[2]), r = Math.max(1e-6, Math.sqrt(lx * lx + ly * ly + lz * lz));
      if (r < g.near || r > g.far || !inCone(lx, ly, lz, r, f.l.reachMpc + (g.clock.eyeRadiusMpc ?? 0), g.axis, g.cos, open)) continue;
      const rank = judge ? judge.of(f.l.light, 0, g.clock.s ? Math.min(1, f.a / g.aCam) : 1, r * g.aCam * Math.max(1, g.aCam / f.a), f.z) : f.l.halo;
      const order = Math.fround(judge?.flux ? pow10(-0.4 * rank) : rank);
      if (judge && !(rank <= judge.cut)) { g.trace?.faint.push({ ...f, rank, order }); continue; }
      if (index < all.length) found.push({ ...f, rank, order });
    }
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
      const placed = placeEntry(view, n * ENTRY_BYTES, cell, off, f.z, judge ? fadeOf(f.rank, judge.cut) : 1);
      if (!placed.ok) broken(placed.error.message, RangeError);
      e.name[2 * n] = f.l.name.hi; e.name[2 * n + 1] = f.l.name.lo; e.light.set(f.l.light, BAND_COUNT * n);
      e.rank[n] = f.order; e.eta[n] = f.eta; e.offset.set(off, 3 * n); e.velocity.set(f.l.speed, 3 * n);
      const o = 7 * n; e.address[o] = f.t.level; for (let a = 0; a < 3; a++) e.address[o + 1 + a] = f.t.lattice[3 * f.i + a]!;
      e.address[o + 4] = f.t.slot[f.i]!; e.address[o + 5] = f.l.slots[0] ?? -1; e.address[o + 6] = f.l.slots[1] ?? -1;
    });
    return e;
  }
  private last: { key: string; from: Vec3; axis: Vec3; cos: number; aCam: number; all: Found[]; missing: number } | undefined;
  private scaleAt(clock: Clock, p: Place) { const d = hypot(...less(p, clock.origin)); return this.epochs.at(this.epochs.grid(Math.max(60, clock.etaNow - clock.s * d))).a; }

  look(c: Cone, max = Infinity): FarEntries {
    const g = this.regionOf(c), judge = judgeOf(c.cut);
    const key = [c.etaNow, c.s, c.eyeRadiusMpc, ...c.origin.cell, ...c.origin.offset, ...c.chi, judge.cut, judge.flux, c.cut.bandWeights, c.share].join(), old = this.last;
    const turned = (a: Vec3, b: Vec3) => acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    const near = old && old.key === key && hypot(...g.from.map((v, i) => v - old.from[i]!)) <= SLACK_MPC && Math.abs(old.aCam / g.aCam - 1) < 4e-4
      && (old.cos <= -1 || acos(g.cos) + turned(g.axis, old.axis) <= acos(old.cos));
    if (!near || old.missing) {
      const open = acos(g.cos), cos = g.cos <= -1 ? -1 : cosine(Math.min(Math.PI, open + Math.min(TURN_RAD, Math.max(0.002, open)))), all = this.candidates({ ...g, cos }, judge, c.cut, 0, !c.heldOnly, Math.max(SLACK_MPC, c.eyeRadiusMpc ?? 0));
      this.last = { key, from: g.from, axis: g.axis, cos, aCam: g.aCam, all, missing: this.missing };
    }
    this.missing = this.last!.missing;
    const e = this.finish(this.last!.all, g, judge);
    return e.count > max ? slice(e, 0, max) : e;
  }
  private regionOf(c: Cone): Region {
    const l = hypot(...c.axis);
    return { from: mpcOf(c.apex), axis: c.axis.map(v => v / l) as Vec3, cos: c.cosHalf, near: c.chi[0], far: c.chi[1], clock: c, aCam: this.scaleAt(c, c.apex), share: c.share };
  }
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
    for (let level = COARSEST; level <= DEEPEST && (level === COARSEST || topOf(level) > least); level++) for (const t of this.walk(g, () => level, true)) {
      if (t.level !== level) continue;
      const cell: number[] = [], offset: number[] = [], name: number[] = [], address: number[] = [], logMass: number[] = [];
      for (let i = 0; i < t.count; i++) {
        if (pow10(t.logM[i]!) < least) break;
        const m = this.seen(t, i, clock, x), mass = m && m.z <= Z_STOP ? this.pathOf(t, i).mass(m.z) : 0;
        if (!(mass >= least) || hypot(...x.map((v, a) => v + t.corner[a]! - g.from[a]!)) > radius) continue;
        for (let a = 0; a < 3; a++) { const w = Math.round(x[a]!); cell.push(w + t.corner[a]!); offset.push(x[a]! - w); }
        name.push(t.name[2 * i]!, t.name[2 * i + 1]!); address.push(t.level, t.lattice[3 * i]!, t.lattice[3 * i + 1]!, t.lattice[3 * i + 2]!, t.slot[i]!); logMass.push(log10(mass));
      }
      yield { level, count: logMass.length, name: Uint32Array.from(name), address: Int32Array.from(address), cell: Int32Array.from(cell), offset: Float64Array.from(offset), logMass: Float32Array.from(logMass),
        radius: Float32Array.from(logMass, l => this.law.r200MeanMpc(pow10(l))) };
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
  tileRows(tile: LatticeCell, now?: Now): FarEntries {
    for (const steps = this.tileRowsSteps(tile, now);;) {
      const step = steps.next();
      if (step.done) return step.value;
    }
  }
  *tileRowsSteps({ level, cell }: LatticeCell, now: Now = this.epochs.today): Generator<void, FarEntries> {
    const clock = { ...NOW, etaNow: now.eta };
    this.trim();
    const x: Vec3 = [0, 0, 0], found: Found[] = [], made = this.web.made;
    const least = webFloor(level), below = level > COARSEST ? webFloor(level - 1) : Infinity;
    for (let from = COARSEST; from <= level; from++) {
      const down = two(level - from), own = cell.map(c => Math.floor(c / down)) as Vec3;
      if (!this.tiles.has(`${from}/${own.join('/')}`)) yield* this.web.openSteps(Math.min(from, FINEST), own.map(v => Math.floor(v / two(Math.max(0, from - FINEST)))) as Vec3);
      const tile = this.hosts(from, own);
      if (!tile.ok) { noteFault(tile.error.message, String(tile.error.index)); continue; }
      const t = tile.value;
      yield;
      for (let i = 0; i < t.count; i++) {
        if (pow10(t.logM[i]!) < least) break;
        if (cell.some((c, a) => Math.floor(t.lattice[3 * i + a]! * down / TILE) !== c)) continue;
        const m = this.seen(t, i, clock, x);
        if (!m) continue;
        const eta = this.epochs.etaOf(m);
        for (const l of this.light(t, i, m, eta, least)) {
          if (l.halo < least || from < level && l.halo >= below) continue;
          found.push({ t, i, l, x: [x[0] + l.at[0], x[1] + l.at[1], x[2] + l.at[2]], eta, z: m.z, a: m.a, rank: 0, order: 0 });
        }
        yield;
      }
    }
    if (this.web.made > made) release();
    return this.finish(found, { from: [0, 0, 0], axis: [0, 0, 1], cos: -1, near: 0, far: Infinity, clock, aCam: now.a }, null);
  }
  tileStands({ level, cell }: LatticeCell, now: Now = this.epochs.today): Float32Array<ArrayBuffer> {
    const each = standsPerOctant(level), out = new Float32Array(24 * each), law = level >= FINEST;
    if (!each) return out;
    const down = two(Math.max(0, level - FINEST)), k = this.web.knot(Math.min(level, FINEST), cell.map(c => Math.floor(c / down)) as Vec3);
    const field = law ? k.calm : k.total, cells = TILE / down / (law ? 2 : 1), wide = tileMpc(level);
    const epoch = this.epochs.at(now.eta), second = this.epochs.displacement(epoch);
    const tideScale = spacing(law ? FINEST - 1 : level) / spacing(Math.min(k.level, TIDE));
    for (let octant = 0, at = 0; octant < 8; octant++) for (let n = 0; n < each; n++, at += 3) {
      const share = standShares(this.seed, { level, cell }, octant, n), [x, y, z] = share.map((v, a) => (v + cell[a]!) * cells) as Vec3;
      for (let a = 0; a < 3; a++) {
        const pull = sample(field, a + 1, x, y, z), atToday = share[a]! * wide + pull;
        out[at + a] = now.eta === this.epochs.today.eta ? atToday
          : atToday + pull * (epoch.D - 1) + second * sample(k.tide, a, x * tideScale, y * tideScale, z * tideScale);
      }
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

  private hostAt(at: Address): Result<{ t: HostTile; i: number }, RecordFault> {
    for (const index of at.cell) {
      const checked = cellIndex(index);
      if (!checked.ok) return failed({ ...checked.error, address: at });
    }
    const tile = this.hosts(at.level, at.cell.map(c => Math.floor(c / TILE)) as Vec3);
    if (!tile.ok) return failed({ ...tile.error, address: at });
    const t = tile.value;
    for (let i = 0; i < t.count; i++) if (t.slot[i] === at.path[0] && t.lattice[3 * i] === at.cell[0] && t.lattice[3 * i + 1] === at.cell[1] && t.lattice[3 * i + 2] === at.cell[2]) return succeeded({ t, i });
    return failed({ kind: 'halo', address: at, message: 'No halo at that address' });
  }
  kinAt(at: Address): Result<{ name: Name; path: Path }, RecordFault> {
    const host = this.hostAt(at);
    if (!host.ok) return host;
    const { t, i } = host.value;
    return succeeded({ name: this.nameOf(t, i), path: this.pathOf(t, i) });
  }
  recordNow(at: Address, eta: number, follow = false, origin?: Place): Result<GalaxyRecord, RecordFault> {
    const host = this.hostAt(at);
    if (!host.ok) return host;
    const { t, i } = host.value;
    if (origin) {
      const emission = this.seen(t, i, { etaNow: eta, s: 1, origin }, [0, 0, 0]);
      if (!emission) return failed({ kind: 'light-cone', address: at, origin, etaMpc: eta, message: 'Light from that galaxy has not reached this place yet' });
      eta = this.epochs.etaOf(emission);
    }
    const e = this.epochs.grid(eta), m = this.epochs.at(e), path = this.pathOf(t, i);
    const member = memberAt(this.nameOf(t, i), path, at.path.slice(1), m, follow, this.law);
    if (!member.ok) return failed({ ...member.error, address: at });
    const q = member.value, g = this.edited(recordOf(q, m), t, i, q.slots);
    if (!g) return failed({ kind: 'hidden', address: at, message: 'Hidden by an edit' });
    const x: Vec3 = [0, 0, 0];
    this.seen(t, i, { etaNow: e, s: 0, origin: NOW.origin }, x);
    return succeeded({ galaxy: g, address: this.addressOf(t, i, q.slots), place: placeOfMember(t, x, q), velocity: this.speedOf(q, m, this.velocity(t, i, m)), axis: axisOf(q.name), turn: turnOf(q.name), eta: e, ...beyond(g) });
  }
  async record(address: Address, etaMpc: number, follow = false, origin?: Place): Promise<Result<GalaxyRecord, RecordFault>> {
    return this.recordNow(address, etaMpc, follow, origin);
  }
  async pair(at: Address, eta = this.law.etaNowMpc): Promise<Pair | null> {
    const host = this.hostAt(at);
    if (!host.ok) { noteFault(host.error.message, keyOf(at)); return null; }
    const h = host.value;
    const m = this.epochs.at(this.epochs.grid(eta)), all = family(this.nameOf(h.t, h.i), this.pathOf(h.t, h.i), m, LEAST[2]!, 1, this.law), mine = at.path.slice(1), key = mine.join();
    let best: Member | undefined, other: number[] = mine.slice(0, -1);
    if (mine.length) best = all.find(q => q.slots.join() === key);
    else for (const q of all) if (q.slots.length === 1 && q.from!.ratio > 0.05 && (!best || q.from!.merges < best.from!.merges)) { best = q; other = q.slots; }
    if (!best?.from) return null;
    const a = best.from, span = Math.min(a.merges, FURTHEST_GYR) - m.t, orbitNow = new Float32Array(96);
    for (let i = 0; i < 32; i++) { const t = m.t + span * i / 31, z = this.law.redshiftAtAgeGyr(t); orbitNow.set(orbit(a, best.into!, { ...momentAt(z, this.law), t }, this.law), 3 * i); }
    return { other: { ...at, path: [at.path[0]!, ...other] }, ratio: a.ratio, etaMerge: a.merges > FURTHEST_GYR ? Infinity : this.law.etaMpc(this.law.redshiftAtAgeGyr(a.merges)), orbit: orbitNow };
  }
  async locate(name: Name, hint?: LatticeCell): Promise<Address | null> {
    const look = (t: HostTile): Address | null => {
      for (let i = 0; i < t.count; i++) if (t.name[2 * i] === name.hi && t.name[2 * i + 1] === name.lo) return this.addressOf(t, i, []);
      for (const [i, f] of this.families.get(t) ?? []) for (const l of f.lit) if (l.name.hi === name.hi && l.name.lo === name.lo) return this.addressOf(t, i, l.slots);
      return null;
    };
    for (const t of this.tiles.values()) { const a = look(t); if (a) return a; }
    if (!hint) return null;
    const tile = this.hosts(hint.level, hint.cell);
    if (!tile.ok) { noteFault(tile.error.message, String(tile.error.index)); return null; }
    const t = tile.value, a = look(t);
    if (a) return a;
    for (let i = 0; i < t.count; i++) for (const q of family(this.nameOf(t, i), this.pathOf(t, i), this.epochs.at(this.law.etaNowMpc), LEAST[2]!, 1, this.law)) if (q.name.hi === name.hi && q.name.lo === name.lo) return this.addressOf(t, i, q.slots);
    return null;
  }
  edits(list: Edit[]) { this.changes = new Map(list.map(e => [keyOf(e.at), e])); this.families.clear(); this.litBytes = 0; this.last = undefined; }

  densityAt(x: Vec3, D = 1, tile?: PullTile): number { return this.squeezed(x, D, tile).density; }
  squeezed(x: Vec3, D = 1, tile: PullTile = cell => this.web.knot(TIDE, cell).total) {
    return squeeze(tile, x, D);
  }
  shapeAt(x: Vec3, D = 1, tile?: PullTile) { return this.squeezed(x, D, tile).shape; }
  async density(key: LatticeCell, eta: number) {
    const h = spacing(key.level), D = this.epochs.at(this.epochs.grid(eta)).D, out = new Float32Array(whole(TILE, 3)), step = key.level > 8 ? 4 : key.level === 8 ? 2 : 1, n = TILE / step;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const v = this.densityAt([i, j, k].map((c, a) => (key.cell[a]! * TILE + (c + 0.5) * step) * h) as Vec3, D);
      for (let a = 0; a < step; a++) for (let b = 0; b < step; b++) out.fill(v, ((i * step + a) * TILE + j * step + b) * TILE + k * step, ((i * step + a) * TILE + j * step + b) * TILE + (k + 1) * step);
    }
    return out;
  }
  private census?: SkyMean;
  private get sky() { return this.census ??= new SkyMean(this.o.causes); }
  standPopulation(now: Now): readonly Stood[] | undefined {
    if (now.eta === this.epochs.today.eta && !this.o.causes) return undefined;
    const floors = Array.from({ length: DEEPEST + 1 }, (_, level) => webFloor(level));
    return this.sky.stands(this.epochs.at(now.eta), this.seed, floors);
  }
  sampleAt(k: number) { return this.sky.sampleAt(k, this.seed); }
  mean(cut: Cut, distance?: number) { return this.sky.mean(cut, this.seed, distance); }

  async pick(wish: Wish, near: Place = NOW.origin): Promise<Result<Address, PickFault>> {
    const address = this.search(wish, near, 1)[0];
    return address ? succeeded(address) : failed({ kind: 'no match', wish, message: 'Nothing like that within reach' });
  }
  search(wish: Wish, near: Place, most: number): Address[] {
    let matches: readonly GalaxyMatch[] = [];
    for (const batch of this.searchGalaxies({ wish, most, budget: Infinity }, near)) {
      if (!batch) continue;
      if (!batch.ok) { noteFault(batch.error.message, 'address' in batch.error ? keyOf(batch.error.address) : String(batch.error.index)); break; }
      matches = batch.value.matches;
    }
    return matches.map(match => match.address);
  }

  *searchGalaxies(request: GalaxySearch, centre: Place | Address): Generator<Result<GalaxyBatch, RecordFault | CellFault> | undefined> {
    const { wish } = request;
    const eta = this.epochs.grid(wish.eta ?? this.law.etaNowMpc), moment = this.epochs.at(eta);
    const origin = 'path' in centre ? this.recordNow(centre, eta) : succeeded({ place: centre });
    if (!origin.ok) { yield origin; return; }
    const near = origin.value.place, clock: Clock = { etaNow: eta, s: 0, origin: near };
    try {
      yield* rankGalaxies(request, (innerMpc, outerMpc) => this.galaxiesInShell(wish, near, clock, moment, innerMpc, outerMpc, request.anchor ?? ('path' in centre ? centre : undefined)));
    } finally { release(); }
  }

  private *galaxiesInShell(wish: Wish, near: Place, clock: Clock, moment: Moment, innerMpc: number, outerMpc: number, anchor?: Address, preview?: HostTile):
  Generator<GalaxyCandidate | CellFault | undefined> {
    const from = mpcOf(near), finalShell = outerMpc === (wish.reach ?? GALAXY_REACH_MPC);
    const minHalo = wish.logHalo && moment.z >= 0 ? pow10(wish.logHalo[0]) : LEAST[2]!;
    const minHost = Math.max(minHalo, wish.logHost && moment.z >= 0 ? pow10(wish.logHost[0]) : 0);
    const deepest = () => {
      let level = DEEPEST;
      while (level > FINEST + 1 && topOf(level) < minHost) level--;
      return level;
    };
    const g: Region = { from, axis: [0, 0, 1], cos: -1, near: innerMpc, far: outerMpc, clock, aCam: 1 };
    const x: Vec3 = [0, 0, 0], acceptsStars = (stars: number) => contains(wish.logStars, log10(stars));
    const requiresBar = wish.bar === true || wish.kinds?.length === 1 && wish.kinds[0] === 'barred spiral';
    if (!innerMpc && wish.logStars && Number.isFinite(wish.logStars[0]) && !wish.satellite && !preview) {
      const massSun = pow10(wish.logStars[1]) / this.law.baryonShare;
      const level = LAW_LEVELS.find(level => webFloor(level) <= massSun) ?? DEEPEST;
      const cell = from.map(v => Math.floor(v / tileMpc(level))) as Vec3;
      const local = anchor?.level === level ? webTileOf(anchor, massSun).cell : undefined;
      const centres = { ...wish, satellite: false };
      if (local?.some((v, i) => v !== cell[i])) {
        const held = this.hosts(level, local);
        if (!held.ok) { yield held.error; return; }
        for (const first of this.galaxiesInShell(centres, near, clock, moment, innerMpc, outerMpc, anchor, held.value)) {
          yield first;
          if (first) break;
        }
      }
      const hosts = this.hosts(level, cell);
      if (!hosts.ok) { yield hosts.error; return; }
      yield* this.galaxiesInShell(centres, near, clock, moment, innerMpc, outerMpc, anchor, hosts.value);
    }
    for (const t of preview ? [preview] : this.walk(g, deepest, true, true)) {
      if (t && 'kind' in t) { yield t; return; }
      yield undefined;
      if (!t) continue;
      this.trim();
      for (let i = 0; i < t.count && pow10(t.logM[i]!) >= minHost; i++) {
        yield undefined;
        if (!this.seen(t, i, clock, x)) continue;
        const path = this.pathOf(t, i);
        if (wish.logHost && !contains(wish.logHost, log10(path.mass(moment.z)))) continue;
        const at = x.map((v, axis) => v + t.corner[axis]!) as Vec3;
        const hostDistanceMpc = hypot(...x.map((v, axis) => v + t.corner[axis]! - from[axis]!));
        const spreadMpc = this.familyReachMpc(pow10(t.logM[i]!), moment.D);
        if (hostDistanceMpc > outerMpc + spreadMpc || hostDistanceMpc < innerMpc - spreadMpc) continue;
        if (wish.density && !contains(wish.density, this.densityAt(at, moment.D))) continue;
        if (wish.shape && this.shapeAt(at, moment.D) !== wish.shape) continue;
        if (!this.matchNeighbours(wish, at, this.addressOf(t, i, []), clock)) continue;
        const known = this.families.get(t)?.get(i);
        if (wish.kinds && known?.eta === clock.etaNow && known.least <= minHalo &&
            !known.lit.some(entry => wish.kinds!.includes(entry.kind) && acceptsStars(entry.stars))) continue;
        const name = this.nameOf(t, i);
        const members = wish.satellite === false ? [{ name, path, slots: [], at: [0, 0, 0] } satisfies Member]
          : family(name, path, moment, minHalo, 1, this.law);
        for (const member of members) {
          if (requiresBar && !this.changes.size && !mayFormBar(member.name, moment.t)) continue;
          if (wish.satellite && !(member.from && member.from.t < moment.t)) continue;
          const delta = less(placeOfMember(t, x, member), near), distanceMpc = hypot(...delta);
          if (distanceMpc < Math.max(innerMpc, wish.nearestMpc ?? 0) ||
              (finalShell ? distanceMpc > outerMpc : distanceMpc >= outerMpc)) continue;
          const address = this.addressOf(t, i, member.slots);
          if (wish.omit && compareAddress(wish.omit, address) === 0) continue;
          yield { address, distanceMpc, ...preview && { haloMassSun: path.mass(moment.z) }, inclinationDeg: inclinationTo(axisOf(member.name), delta, distanceMpc),
            read: () => {
              const row = wish.logStars && !this.changes.size ? recordOf(member, moment, acceptsStars) : recordOf(member, moment);
              return row ? this.edited(row, t, i, member.slots) : null;
            } };
        }
      }
    }
  }

  private matchNeighbours(wish: Wish, at: Vec3, host: Address, clock: Clock): boolean {
    if (wish.near) {
      let closest = Infinity;
      const rows = this.around(placeOf(at), wish.near.within[1], clock, pow10(wish.near.logMass));
      for (let i = 0; i < rows.count; i++) {
        if (rows.address[7 * i + 5] === -1 && compareAddress(addressRow(rows, i), host) !== 0) closest = Math.min(closest, this.distanceTo(rows, i, at));
      }
      if (!contains(wish.near.within, closest)) return false;
    }
    if (wish.company) {
      const rows = this.around(placeOf(at), 1, clock, 1e11);
      let count = 0;
      for (let i = 0; i < rows.count; i++) {
        const record = this.recordNow(addressRow(rows, i), rows.eta[i]!);
        if (!record.ok) { noteFault(record.error.message, keyOf(record.error.address)); continue; }
        if (record.value.galaxy.stars > 1e10) count++;
      }
      if (!contains(wish.company, count - 1)) return false;
    }
    return true;
  }

  private distanceTo(e: FarEntries, i: number, x: Vec3) { const v = new DataView(e.gpu); return hypot(...x.map((q, a) => v.getInt32(i * ENTRY_BYTES + 4 * a, true) + e.offset[3 * i + a]! - q)); }

  async tile(key: LatticeCell): Promise<Result<HaloTile, CellFault>> {
    const tile = this.hosts(key.level, key.cell);
    if (!tile.ok) return tile;
    const t = tile.value, n = t.count, cell = new Int32Array(3 * n), offset = new Float32Array(3 * n), growthPath = new Float32Array(n * KNOTS.length), bound = new Float32Array(KNOTS.length), top = new Float64Array(BAND_COUNT);
    for (let i = 0; i < 3 * n; i++) { const w = Math.round(t.at[i]!); const index = cellIndex(w + t.corner[i % 3]!); if (!index.ok) return index; cell[i] = index.value; offset[i] = t.at[i]! - w; }
    for (let i = 0; i < n; i++) { const p = this.pathOf(t, i); for (let k = 0; k < KNOTS.length; k++) growthPath[i * KNOTS.length + k] = log10(p.mass(KNOTS[k]!)); }
    if (n) for (let k = 0; k < KNOTS.length; k++) for (const fell of [false, true]) { mostLight(t.logM[0]!, KNOTS[k]!, fell, top); for (const v of top) bound[k] = Math.max(bound[k]!, v); }
    return succeeded({ key, count: n, name: t.name.slice(), cell, offset, psi1: t.pull.slice(), psi2: t.pull2.slice(), born: t.born.slice(), ends: new Float32Array(n).fill(9), parent: new Int32Array(n).fill(-1), growthPath, slot: t.slot.slice(), lattice: t.lattice.slice(), box: t.box.slice(), bound });
  }
  save(): ArrayBuffer {
    const head: unknown[] = [], parts: Uint8Array[] = [];
    for (const [k, t] of this.tiles) { const short = shortOf(t); if (short) noteFault('A tile of galaxies is not whole and cannot be saved', `${k}, ${t.count} galaxies: ${short}`); }
    for (const t of this.tiles.values()) { head.push([t.level, t.cell, t.count, t.top, t.below ? 1 : 0]); for (const a of [t.at, t.box, t.below, t.name, t.pull, t.pull2, t.logM, t.speed, t.born, t.lattice, t.slot]) if (a) parts.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); }
    const h = new TextEncoder().encode(JSON.stringify([2, this.seed, head, this.key])), size = parts.reduce((s, p) => s + p.length, 4 + h.length), out = new Uint8Array(size);
    new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4);
    let o = 4 + h.length;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out.buffer;
  }
  load(saved: ArrayBuffer) {
    const data = restoreTiles(saved, this.seed, this.key, this.law === cosmos);
    if (!data.ok) return data;
    for (const t of data.value) {
      const k = t.level + '/' + t.cell.join('/');
      if (!this.tiles.has(k)) { this.tiles.set(k, t); this.hostBytes += hostBytes(t); }
    }
    return succeeded(undefined);
  }
  cost() { return { bytes: this.hostBytes + this.litBytes + this.web.bytes, tiles: this.web.made, seconds: this.web.seconds }; }
  forget(all = false) { this.last = undefined; this.web.forget(); this.families.clear(); this.litBytes = 0; if (all) { this.tiles.clear(); this.hostBytes = 0; } }
}

// source: hosts.ts, level 9's peaks begin at 2.6e12 Suns, each coarser level at 8 times that; below, the law's least masses
export const webFloor = (level: number) => level <= FINEST ? 2.6e12 * two(3 * (FINEST - level)) : LEAST[level - FINEST - 1]!;
export function webTileOf({ level: from, cell }: Pick<Address, 'level' | 'cell'>, haloMassSun: number): LatticeCell {
  let level = from;
  while (level < DEEPEST && haloMassSun < webFloor(level)) level++;
  return { level, cell: cell.map(c => Math.floor(c * two(level - from) / TILE)) as Vec3 };
}

export const openCatalogue = (o: Options = {}) => new Sky(o);
export { lightAt };
