/**
 * Every young nebula of a galaxy, drawn once from its star formation (laws and sources: chain.ts). A list of numbers, not
 * of grids: some tens of bytes per region. The renderer takes its biggest regions from here, its explosions, and what is
 * left as a mean; the census tool (tools/objects/nebula-census) counts it all.
 */
import { pcg4d } from '../../../../core/random/rng';
import { stellarBudget } from '../galaxy-model';
import { birthplace, clump, sceneDust } from '../gas/birthplace';
import { molecularSite } from '../gas/clouds';
import type { AnalyticDiscGas } from '../gas/field';
import { ABSORBED_PER_SFR, absorbedRate } from '../gas/light/ionisation';
import { MILKY_WAY } from '../../catalogue/milky-way';
import { MYR_PER_KPC_PER_KMS } from '../../../../core/math/dynamics-units';
import { oh12 } from '../gas/light/metallicity';
import { verticalAt } from '../gas/flow/vertical';
import { evalYoungMidplaneZ, smoothstep01, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { burst, PATCHES, stream, WIDE } from './bunch';
import * as L from './chain';

type V3 = [number, number, number];
/** The census's own random stream, clear of the ones in streams.ts. */
const STREAM = 97;
const T32 = 1 / 4294967296;
/** Four numbers in (0, 1) for one key. */
const four = (seed: number, a: number, b: number) => { const r = pcg4d(seed, STREAM, a >>> 0, b >>> 0); return r.map(x => (x + 0.5) * T32) as [number, number, number, number]; };
const gauss = (u: number, v: number) => Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);

export interface Complex {
  /** Slot (names its random numbers and its place) and generation. */
  slot: number; generation: number;
  /** Stars formed, Msun; time since the first ones, Myr. */
  msun: number; ageMyr: number;
  /** 100 for the first slot, falling as its rank: a mass scale that no edit of the galaxy changes. */
  rank: number;
  /** Birthplace: kpc and radians in the disc, height in pc above the young mid-plane. */
  r: number; phi: number; zPc: number;
  /** Where its stars are now, scene units, and how far that is from the birthplace. */
  at: V3; moved: V3;
  /** Its own drift through the gas, pc. Its cloud goes round the galaxy with it; `moved` counts from the arms. */
  wanderPc: number;
  /** Its cloud: Msun, pc, cm^-3; the disc's own density there; most massive cluster; [O/H]. */
  cloudMsun: number; cloudPc: number; cloudN: number; discN: number; top: number; logZ: number;
  /** 0 between the arms, 1 on the crest. */
  ridge: number;
  /** Star formation of its neighbourhood (about a kpc) when it was born, over the usual there. */
  surge: number;
}
export interface Region {
  complex: number;
  /** Scene units. Radius, pc. */
  at: V3; radiusPc: number;
  /** Photons/s: from the stars, and used up inside. Ages Myr. Stars formed, Msun; clusters merged in it. */
  q: number; held: number; ageMyr: number; msun: number; clusters: number;
  /** Heaviest living star, Msun; ionised density, cm^-3. */
  star: number; n: number;
  members: Member[];
}
/** A cluster of a region: rank in its complex (names its stars), Msun, Myr, place. */
export interface Member { k: number; msun: number; ageMyr: number; at: V3 }
export interface Blast { complex: number; at: V3; ageKyr: number; msun: number }
export interface Census {
  complexes: Complex[]; regions: Region[]; blasts: Blast[];
  /** Clouds: Msun, pc, state (0 no stars yet, 1 young stars), and whether the light is only reflected. */
  clouds: { complex: number; msun: number; radiusPc: number; active: boolean; reflects: boolean }[];
  /** Holes blown by clusters, pc. */
  holes: { complex: number; radiusPc: number }[];
  /** Wolf-Rayet stars, and how long each has been one. */
  wolfRayet: { complex: number; at: V3; msun: number; sinceMyr: number }[];
  /** Msun/yr; photons/s of all stars drawn; the factor that brings them to the galaxy's own rate; share leaving the regions. */
  sfr: number; q: number; scale: number; leaked: number;
  /** Photons/s of regions below Q_LIMIT, kept as a mean only. */
  faintQ: number; faintCount: number;
  /** Per century. */
  ccRate: number; iaRate: number;
  slots: number; stars: number;
}
/** Regions with less light than this stay in the mean: about one B0 star. */
export const Q_LIMIT = 1e47;
const HOSTS = 24;
/** Remnants older than this are gone, kyr. */
export const BLAST_WINDOW = 500;

/** How readily the disc forms stars at a place, 0-1: the rules of star-clusters.ts, at the birthplace. */
export function birthChance(ctx: GalaxyStructureContext, column: number, radius: number) {
  const p = ctx.params, q = p.quenchRadius ?? 0, open = (x: number | undefined) => Math.min(Math.max(x ?? 0, 0), 1);
  const quench = 1 - smoothstep01(0, 0.22, q) * (1 - 1 / (1 + Math.exp(-(radius - q) / 0.16)));
  const hot = smoothstep01(0, .18, p.bulge) * (1 - smoothstep01(0, .4, p.nuclearRing ?? 0));
  const formation = 1 - hot * (1 - smoothstep01(.65, 1.6, radius / Math.max(.06, p.bulgeSize)));
  const shear = smoothstep01(.3, 1, p.bar) * (1 - smoothstep01(.35, .95, radius / Math.max(.25, p.barLen)));
  const edge = smoothstep01(1.05, 2.35, radius), stir = Math.max(open(p.collisionalRing), open(p.ramPressure), open(p.polarRing), smoothstep01(0, .45, p.mergerSep ?? 0));
  return (.00001 + .99999 * formation) * column / (column + 5) * quench * (1 - .86 * shear * (1 - ctx.wEllip)) * (1 - .94 * edge * (1 - stir));
}

/**
 * Height of young stars over that of the molecular gas. Stars form where gas is densest (n^1.5 alone gives 0.82); set to
 * 0.5 by the Milky Way's regions, whose scale height is 30 pc (Anderson+2019 ABS) in gas of 54 pc rms.
 */
export const BIRTH_HEIGHT = 0.5;
/** This many of the heaviest complexes are placed in a clump found coarse to fine [A]. */
const DENSE = 1200;

/** Tries for a birth's place: round its site by the big patches, then close by for the small ones. */
const WIDE_TRIES = 12, NEAR_TRIES = 8, NEAR_KPC = 0.12;
/** Means of the wide tries above this are too rare to look for among the lightest complexes. */
const WIDE_MOST = 5;
interface Birth { surge: number; share: number; settle: () => { x: number; y: number } }
/**
 * Where round its site a slot's complexes are born, given when in the cycle (w): drawn with chance ~ the burst field there and
 * then. share: the field's mean over the wide tries, by which the slot's chance of forming stars goes, so that births are as
 * many times the usual as the field says, and not only sorted among themselves. A slot's time never depends on its place:
 * then an edit that moves the gas moves births, but ages no star.
 */
function birthOf(seed: number, slot: number, r: number, phi: number, w: number): Birth {
  const next = stream(seed, slot), wide = L.armSpread(r), myr = -w * L.CYCLE;
  const at = pick(seed, next, r * Math.cos(phi), r * Math.sin(phi), myr, WIDE_TRIES, wide, 0, WIDE);
  // The small patches only settle the place: looked at once the slot is known to be listed, which most are not.
  return { surge: at.high, share: at.mean, settle: () => pick(seed, next, at.x, at.y, myr, NEAR_TRIES, NEAR_KPC, WIDE, PATCHES.length) };
}
/**
 * One of several tries round x, y. A try wins with chance ~ v if v / -ln(a number of its own) is the highest. A steep power mean
 * in place of the highest gives the winner nearly alone, and moves smoothly from one to another as an edit of the galaxy shifts the field.
 */
function pick(seed: number, next: () => number, x: number, y: number, myr: number, tries: number, scatter: number, from: number, to: number) {
  let all = 0, sx = 0, sy = 0, sv = 0, sum = 0;
  for (let j = 0; j < tries; j++) {
    const g = Math.sqrt(-2 * Math.log(next())) * scatter, a = 2 * Math.PI * next(), dx = g * Math.cos(a), dy = g * Math.sin(a), v = burst(seed, x + dx, y + dy, myr, from, to), e = v / -Math.log(next()), p = e * e * e * e * e;
    sum += v; all += p; sx += p * dx; sy += p * dy; sv += p * v;
  }
  return { x: x + sx / all, y: y + sy / all, high: sv / all, mean: sum / tries };
}

/** The first slots are listed whatever their mass, so that slot i is list entry i for the star clusters of the scene. */
export const SLOTS_KEPT = 16384;
const SAMPLE = 4096;
const NONE = {} as never;
/**
 * Complexes of one cycle, alive or not, in slot order: all of them, or the first `only` slots. Their masses add up to the star
 * formation of the cycle, but for the scatter of the few heaviest and 1-2 % in the lightest, which are not looked for to the last.
 *
 * dN/dm ~ m^-2 means N(> m) = B / m: a Poisson process in rank, G_1 < G_2 < ..., gives masses B / G_i, heaviest first. A place
 * that forms stars with chance w scales its mass by w, which for this law is the same as keeping it with chance w - but
 * changes smoothly, so a small edit of the galaxy never makes a complex come or go. The local top mass h enters as
 * 1 / m = G / (B w) + 1 / h, and B follows from the mean of w ln(h / least mass) over the first places.
 */
export function drawComplexes(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, sfr: number, only = Infinity): { list: Complex[]; slots: number } {
  const seed = gas.frame.params.seed >>> 0, k = gas.kpcPerUnit, pc = 1 / (1000 * k), t = gas.tables, now = ctx.params.stellarTimeMyr ?? 0;
  const want = sfr * 1e6 * L.CYCLE, list: Complex[] = [];
  if (!(want > L.COMPLEX_MIN)) return { list, slots: 0 };
  // Stars per cloud: what a cloud's life at the galaxy's own depletion time leaves.
  const efficiency = Math.min(0.3, sfr * 1e6 * L.CLOUD_ALL / (L.CLOUD_SHARE * t.mH2)), least0 = L.meanMass(L.COMPLEX_MIN, 4 * L.COMPLEX_MIN);
  // least: the chance below which this slot's complex is too light to list; the dear part is skipped as soon as that is sure.
  const chance = (i: number, least = 0) => {
    const site = molecularSite(gas, i, seed), column = Math.max(0, gas.sigma('H2', site.r, site.phi)), base = birthChance(ctx, column, site.r / k);
    if (base * WIDE_MOST < least) return null;
    const w = four(seed, i, 1)[2], born = birthOf(seed, i, site.r, site.phi, w);
    // Star formation per kpc^2: the local gas over the galaxy's depletion time.
    const top = L.clusterTop(column * 1e6 * sfr / t.mH2 * born.surge), hi = Math.max(4 * L.COMPLEX_MIN, L.COMPLEX_OVER_CLUSTER * top);
    // Fewer, heavier complexes where the limit is high, so that stars still follow the gas.
    return { site, born, column, top, hi, chance: born.share * base * least0 / L.meanMass(L.COMPLEX_MIN, hi) };
  };
  const look = Array.from({ length: SAMPLE }, (_, i) => chance(i)!), best = look.map(x => x.chance).sort((x, y) => y - x)[SAMPLE >> 7]!;
  if (!(best > 0)) return { list, slots: 0 };
  // Sum of B w / (G + B w / h) over ranks, from the least mass up.
  const B = want * SAMPLE / look.reduce((s, x) => s + x.chance * Math.log(x.hi / L.COMPLEX_MIN), 0);
  const slots = Math.min(4e6, Math.max(SLOTS_KEPT, Math.ceil(0.65 * B * best / L.COMPLEX_MIN))), sun = Math.min(1, Math.max(0, ctx.params.localIsm ?? 0));
  // Radians per Myr by which gas overtakes the arms, from the gas model's own rotation curve in km/s. (evalSpiralKinematics works in
  // units of its own when a scene has no potential table: read as 20 Myr they gave drifts near 150 km/s where some 40 are due.)
  const pattern = gas.model.sample('omega', ctx.rCorotation * k), drift = (r: number) => -ctx.winding * (gas.model.sample('omega', r) - pattern) / MYR_PER_KPC_PER_KMS;
  for (let slot = 0, G = 0; slot < Math.min(Math.max(only, SWEEPERS), slots); slot++) {
    const [u, , w, x] = four(seed, slot, 1);
    G -= Math.log(u);
    const { site, born, column, top, hi, chance: p } = look[slot] ?? chance(slot, slot < SLOTS_KEPT ? 0 : G * L.COMPLEX_MIN / B) ?? NONE;
    if (!site) continue;
    let msun = 1 / (G / (B * Math.max(p, 1e-30)) + 1 / hi);
    if (msun < L.COMPLEX_MIN && slot >= SLOTS_KEPT) continue;
    // The gas map's crest is a line; births spread round it, in bursts.
    const { x: sx, y: sy } = born.settle();
    const rKpc = Math.hypot(sx, sy), phi = Math.atan2(sy, sx);
    // The Sun's own neighbourhood is filled by hand from the real associations (makers/galaxy/physics/gas/flow/reynolds.ts).
    if (sun > 0) msun *= 1 - sun * (1 - smoothstep01(1.2, 1.6, Math.hypot(sx - MILKY_WAY.r0Kpc, sy)));
    const phase = w * L.CYCLE + now, generation = Math.floor(phase / L.CYCLE), ageMyr = phase - generation * L.CYCLE;
    const cloudMsun = L.cloudMass(msun, efficiency, L.cloudTop(column)), cloudPc = L.cloudRadius(cloudMsun), radius = rKpc / k;
    const [a, b, c, d] = four(seed, slot, 2 + 8 * generation), layer = verticalAt(t.vertical, rKpc);
    const zPc = gauss(a, b) * layer.H2.rms * BIRTH_HEIGHT;
    // They stay with the cloud while it lives, then drift downstream and apart.
    const free = ageMyr * smoothstep01(3, L.CLOUD_ALL, ageMyr), turn = drift(rKpc) * free;
    const [e, f, g, h] = four(seed, slot, 3 + 8 * generation), speed = (.007 + .014 * x) * free / k;
    const z0 = evalYoungMidplaneZ(ctx, radius, phi) + zPc * pc, y0 = radius * Math.sin(phi), x0 = radius * Math.cos(phi);
    const at: V3 = [radius * Math.cos(phi + turn) + gauss(c, d) * speed, radius * Math.sin(phi + turn) + gauss(e, f) * speed, z0 + gauss(g, h) * speed * .32];
    list.push({ slot, generation, msun, rank: 100 / (1 + slot), ageMyr, r: rKpc, phi: phi, zPc, at, moved: [at[0] - x0, at[1] - y0, at[2] - z0], wanderPc: speed / pc * Math.hypot(gauss(c, d), gauss(e, f), .32 * gauss(g, h)), cloudMsun, cloudPc,
      cloudN: L.cloudDensity(cloudMsun), discN: Math.max(0.05, (column / layer.H2.rms + gas.sigma('HI', rKpc, phi) / layer.HI.rms) / Math.sqrt(2 * Math.PI) * L.H_PER_MSUN_PC3 * Math.exp(-0.5 * (zPc / layer.HI.rms) ** 2)),
      top, logZ: oh12(t.profiles, rKpc) - 8.69, ridge: site.ridge, surge: born.surge });
  }
  // The first slots hold the heaviest: they get a dense clump of the scene's own dust field as birthplace, small young ones a denser spot near by.
  const dust = sceneDust(ctx);
  list.forEach((c, i) => {
    // The engine's clumps are found by the height above the midplane, not by z.
    const x0 = c.at[0] - c.moved[0], y0 = c.at[1] - c.moved[1], plane = dust.plane(x0, y0), old: V3 = [x0, y0, c.at[2] - c.moved[2] - plane];
    if (i >= DENSE && (c.msun < 300 || c.ageMyr > 12)) return;
    const born = i < DENSE ? birthplace(gas, dust, c.slot, c.generation, c.r, c.phi, BIRTH_HEIGHT) : clump(dust, seed, 65536 * (c.generation & 4095) + c.slot, old, pc, [{ n: 6, scatter: 40, width: 16, height: 10 }]).map((v, a) => a === 2 ? v + plane : v) as V3;
    c.at = [born[0] + c.moved[0], born[1] + c.moved[1], born[2] + c.moved[2]];
    c.zPc = (born[2] - evalYoungMidplaneZ(ctx, c.r / k, c.phi)) / pc;
  });
  sweep(list, pc);
  if (only < SWEEPERS) list.length = Math.min(list.length, only);
  return { list, slots };
}

/** This many of the heaviest slots may blow holes that later births feel, if they made this many stars (Msun). */
const SWEEPERS = 400, SWEEP_MASS = 3000;
/** Winds and explosions of an older complex have swept its gas into a wall: what would be born inside its hole is born on the wall. */
function sweep(list: Complex[], pc: number) {
  const free = (age: number) => age * smoothstep01(3, L.CLOUD_ALL, age), old = list.slice(0, SWEEPERS).filter(p => p.msun > SWEEP_MASS && p.ageMyr > 3 && p.ageMyr < 50);
  // Oldest first, each where it was drawn, so that the answer does not hang on the order of the list.
  const holes = old.map(p => ({ p, at: [...p.at] as V3, own: free(p.ageMyr), far: 600 * pc + Math.hypot(p.moved[0], p.moved[1]) })).sort((a, b) => b.p.ageMyr - a.p.ageMyr);
  for (const c of list) {
    if (c.ageMyr > 40) continue;
    let x = c.at[0] - c.moved[0], y = c.at[1] - c.moved[1]; const x0 = x, y0 = y;
    for (const { p, at, own, far } of holes) {
      const then = p.ageMyr - c.ageMyr;
      if (then < 3) break;
      // Farther than it has drifted and its hole can reach.
      if (Math.abs(x - at[0]) > far || Math.abs(y - at[1]) > far || p === c) continue;
      const k = free(then) / Math.max(1e-6, own), px = at[0] - p.moved[0] * (1 - k), py = at[1] - p.moved[1] * (1 - k), dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
      if (d > 600 * pc || !(d > 0)) continue;
      // Holes open and close smoothly in age and mass, and the wall is where their inside ends.
      const real = smoothstep01(3, 6, then) * smoothstep01(SWEEP_MASS, 2 * SWEEP_MASS, p.msun) * (1 - smoothstep01(40, 50, p.ageMyr)), R = Math.min(600, L.bubbleRadius(p.msun, then, p.discN)) * real * pc;
      if (d < R) { const f = (0.85 * R + 0.15 * d) / d; x = px + dx * f; y = py + dy * f; }
    }
    if (x === x0 && y === y0) continue;
    c.at = [c.at[0] + x - x0, c.at[1] + y - y0, c.at[2]]; c.r = Math.hypot(x, y) / (1000 * pc); c.phi = Math.atan2(y, x);
  }
}

interface Cluster extends Member { q: number; star: number; radius: number }

/** Every star above 8 Msun of the k-th cluster of a complex, one by one. The count is Poisson, so a small cluster may have none. */
export function eachHeavyStar(seed: number, c: { slot: number; generation: number }, k: number, msun: number, fn: (mass: number, j: number) => void) {
  const mean = L.HEAVY_PER_MSUN * msun;
  for (let j = 0, sum = 0; j < 200000; j += 2) {
    const s = four(seed ^ 0x5a17, c.slot + (c.generation & 255) * 0x1000000, 65536 * k + j);
    for (const o of [0, 2]) {
      sum -= Math.log(s[o]!);
      if (sum > mean) return;
      fn(L.starMass(s[o + 1]!), j + o / 2);
    }
  }
}
/** Lanes 0-3 of a complex's cluster, for whoever draws more of it. */
export const memberRandom = (seed: number, c: { slot: number; generation: number }, k: number, lane: number) => four(seed ^ 0x71c3, c.slot + (c.generation & 255) * 0x1000000, 4096 * k + lane);

/** Stars formed today, Msun/yr, by the scene's own bookkeeping. */
export const censusSfr = (gas: AnalyticDiscGas, activity: number) => absorbedRate(gas, activity) / ABSORBED_PER_SFR;

const drawn = new WeakMap<AnalyticDiscGas, { key: string; census: Census }>();
const firsts = new WeakMap<AnalyticDiscGas, { key: string; list: Complex[] }>();
/** The first n slots alone, for the scene's star clusters: the same complexes the census holds, without drawing the rest. */
export function firstComplexes(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number, n: number): Complex[] {
  const key = JSON.stringify([activity, ctx.params, sceneDust(ctx)]), whole = drawn.get(gas), known = firsts.get(gas);
  if (whole?.key === key) return whole.census.complexes;
  if (known?.key === key && known.list.length >= n) return known.list;
  const { list } = drawComplexes(ctx, gas, censusSfr(gas, activity), n);
  firsts.set(gas, { key, list });
  return list;
}
/** The census of a galaxy's disc, drawn once for its gas, activity and time. */
export function galaxyCensus(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number): Census {
  const p = ctx.params, key = JSON.stringify([activity, p, sceneDust(ctx)]), known = drawn.get(gas);
  if (known?.key === key) return known.census;
  const census = drawCensus(ctx, gas, activity);
  drawn.set(gas, { key, census });
  return census;
}

export function drawCensus(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number): Census {
  const sfr = gas.tables?.mH2 ? censusSfr(gas, activity) : 0, seed = gas.frame.params.seed >>> 0, pc = 1 / (1000 * gas.kpcPerUnit);
  const { list, slots } = drawComplexes(ctx, gas, sfr), budget = stellarBudget(ctx.params);
  const out: Census = { complexes: list, regions: [], blasts: [], clouds: [], holes: [], wolfRayet: [], sfr, q: 0, scale: 1, leaked: 0, faintQ: 0, faintCount: 0,
    ccRate: 0, iaRate: L.iaPerCentury(budget.stellarMass, budget.bulgeFraction, sfr), slots, stars: 0 };
  let leaked = 0;
  list.forEach((c, index) => {
    const spread = L.spreadMyr(c.cloudPc), top = Math.min(c.top, c.msun), first = L.CYCLE - L.CLOUD_WAIT;
    if (c.msun < L.COMPLEX_MIN || c.ageMyr > 40 + spread && c.ageMyr < first) return;
    const cloud = c.ageMyr < L.CLOUD_ALL - L.CLOUD_WAIT || c.ageMyr >= first ? { complex: index, msun: c.cloudMsun, radiusPc: c.cloudPc, active: false, reflects: false } : null;
    if (cloud) out.clouds.push(cloud);
    if (c.ageMyr >= first) return;
    // A family of clusters, dN/dm ~ m^-2, heaviest first: mass above m falls as 1/m, so ranks give the masses.
    const A = c.msun / Math.max(1, Math.log(top / Math.min(L.CLUSTER_MIN, 0.5 * top))), here: Cluster[] = [];
    let left = c.msun, rank = 0, dying = 0;
    for (let k = 0; left > 0 && k < 40000; k++) {
      const [u, v] = four(seed, c.slot, 16 + 8 * (c.generation & 1023) + 8192 * (k + 1));
      rank -= Math.log(u);
      const law = 1 / (rank / A + 1 / top), m = law < L.CLUSTER_MIN ? left : Math.min(left, law);
      left -= m;
      const age = c.ageMyr - spread * L.birthStage(v);
      if (age <= 0) continue;
      const [a, b, g] = four(seed, c.slot, 17 + 8 * (c.generation & 1023) + 8192 * (k + 1));
      // Stars follow the cloud's gas, density ~ r^-2: even in radius, so they crowd round the middle where the heaviest sits.
      const far = k ? c.cloudPc * a * pc : 0, z = 2 * b - 1, across = far * Math.sqrt(1 - z * z);
      const at: V3 = [c.at[0] + across * Math.cos(2 * Math.PI * g), c.at[1] + across * Math.sin(2 * Math.PI * g), c.at[2] + 0.6 * far * z];
      let q = 0, star = 0;
      eachHeavyStar(seed, c, k, m, (M, j) => {
        const life = L.starLife(M);
        out.stars++;
        if (age < life) { q += L.starQ(M) * L.starFade(age / life); if (M > star) star = M; const wr = L.wrTime(M, c.logZ); if (wr && age > life - wr) out.wolfRayet.push({ complex: index, at, msun: M, sinceMyr: age - life + wr }); }
        else {
          if (age - life < 5) dying++;
          if (1e3 * (age - life) < BLAST_WINDOW) {
            // Leaves home at some 4.5 km/s each way, a tenth of them much faster.
            const [d, e, f2, i] = four(seed ^ 0x3b1a, c.slot, 131072 * k + j), go = (i < 0.1 ? 25 : 4.5) * life * pc;
            const [p2, r2] = four(seed ^ 0x3b1b, c.slot, 131072 * k + j);
            out.blasts.push({ complex: index, ageKyr: 1e3 * (age - life), msun: M, at: [at[0] + gauss(d, e) * go, at[1] + gauss(f2, p2) * go, at[2] + 0.5 * gauss(p2, r2) * go] });
          }
        }
      });
      if (q > 0) here.push({ k, msun: m, ageMyr: age, at, q, star, radius: L.regionRadius(q, age, c.cloudPc, c.cloudN, c.discN) });
    }
    out.ccRate += dying / 5e4;
    const total = here.reduce((s, x) => s + x.q, 0);
    out.q += total;
    if (cloud) { cloud.active = here.length > 0 || c.ageMyr > 0; cloud.reflects = total > 0 && total < 1e47; }
    if (c.ageMyr > 3 && L.HEAVY_PER_MSUN * c.msun * Math.min(1, c.ageMyr / 40) > 3) { const r = L.bubbleRadius(c.msun, c.ageMyr, c.discN); if (r > 30) out.holes.push({ complex: index, radiusPc: r }); }
    // Fronts that overlap are one region round the brightest cluster. Its joined light pushes the front out, which may
    // reach the next cluster: gone over until none is left to join.
    here.sort((a, b) => b.q - a.q);
    let found: Region[] = here.map(x => ({ complex: index, at: x.at, radiusPc: x.radius, q: x.q, held: 0, ageMyr: x.ageMyr, msun: x.msun, clusters: 1, star: x.star, n: 0, members: [{ k: x.k, msun: x.msun, ageMyr: x.ageMyr, at: x.at }] }));
    // Clusters too faint to be listed look for a host among the brightest HOSTS only: a heavy complex holds thousands.
    for (let joined = found.length > 1, pass = 0; joined && pass < 6; pass++) {
      joined = false;
      const kept: Region[] = [];
      for (const x of found) {
        const reach = x.q < Q_LIMIT ? Math.min(HOSTS, kept.length) : kept.length;
        let host: Region | undefined;
        for (let i = 0; i < reach && !host; i++) { const r = kept[i]!; if (Math.hypot(r.at[0] - x.at[0], r.at[1] - x.at[1], r.at[2] - x.at[2]) / pc < r.radiusPc + x.radiusPc) host = r; }
        if (!host) { kept.push(x); continue; }
        joined = true;
        host.members.push(...x.members); host.q += x.q; host.msun += x.msun; host.clusters += x.clusters; host.star = Math.max(host.star, x.star);
        host.radiusPc = Math.max(Math.cbrt(host.radiusPc ** 3 + x.radiusPc ** 3), L.regionRadius(host.q, host.ageMyr, c.cloudPc, c.cloudN, c.discN));
      }
      found = kept;
    }
    for (const r of found) {
      r.held = r.q * L.heldShare(r.radiusPc, c.cloudPc); r.n = L.ionisedN(r.held, r.radiusPc);
      leaked += r.q - r.held;
      if (r.q >= Q_LIMIT) out.regions.push(r); else { out.faintQ += r.q; out.faintCount++; }
    }
  });
  out.regions.sort((a, b) => b.held - a.held);
  // The galaxy's light belongs to its star formation: a finite draw is brought to it by one factor for all.
  out.scale = out.q > 0 ? absorbedRate(gas, activity) / out.q : 0;
  out.leaked = out.q > 0 ? leaked / out.q : 0;
  return out;
}
