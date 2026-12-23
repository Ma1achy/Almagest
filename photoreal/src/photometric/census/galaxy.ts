// One galaxy, from its name, the growth of its halo and the time asked for.
//
//   halo growth -> star formation history -> stars, metals, gas, dust, black hole
//   -> size, bulge, disc, bar, arms, mergers
//
// Every number follows from one past, so none can disagree with another. The
// past is worked out on a fixed ladder of 64 cosmic times, never on one that
// depends on the question: asked at any time, in any order, near or far, a
// galaxy is the same. Constants in LAW were fitted as docs/galaxy-census.md says.
import { ageAt, BARYONS, expansion, HUBBLE_GYR, r200, redshiftAt, v200 } from './cosmos';
import { child, flicker, normal, uniform, type Name } from './chance';
import { addLight, BAND_NAMES, NB, REDDENING, type Band } from './starlight';

export const LAW = {
  /** Gas given back by dying stars (Chabrier stars). */
  returned: 0.41,
  // Share of infalling gas made into stars: 2 e / ((M/M1)^-b + (M/M1)^c); each constant drifts with z/(1+z).
  // Form: Moster, Naab & White (2018).
  m1: 11.008, m1z: 1.867, m1y: 1.113, e0: 0.242, ez: 0.603, b0: 1.347, bz: 0.635, by: -1.363, c0: 0.52, cz: 0.748,
  /** Webb finds more early galaxies than infall alone explains: extra efficiency, dex, reached by z = 9. Cause unknown. */
  early: 0.966,
  own: 0.12, slow: 0.16, slowGyr: 1.2, fast: 0.2, fastGyr: 0.06, growthSpread: 0.22,
  // A halo above its own mass limit keeps its gas hot and star formation dies down.
  quiet: 12.168, quietZ: 0.137, quietSpread: 0.319, quietGyr: 0.324,
  // Satellites: a wait, then a fast end (Wetzel et al. 2013).
  wait: 3.263, waitMass: -0.148, waitZ: -1.0, endGyr: 0.6,
  // Discs follow their halo.
  size: 0.0205, sizeZ: 0.05, sizeSpread: 0.17, sizeTop: 13.2,
  dense: 0.5, puff: 0.3, inward: 0.22, destroy: 1.0, icl: 0.438,
  /** Sinking of satellites, over the published time. */
  sink: 1.3, barTop: 0.62, dustScale: 1,
};

// --- halo growth ---------------------------------------------------------------
/** M(z). `slope` is dM/dt in Msun/yr. */
export interface Path { mass(z: number): number; slope(z: number): number }

// Mean growth of Fakhouri, Ma & Boylan-Kolchin (2010) has a closed form:
// (M/1e12)^-0.1 is linear in 1.11 z - 0.11 ln(1+z), because the expansion rate cancels.
const PULL = 46.1e-12 * HUBBLE_GYR * 1e9 * 0.1;
// Neighbouring questions share a redshift, so the last answers are kept.
let paceZ = -1, paceV = 0;
const pace = (z: number) => z === paceZ ? paceV : (paceV = (1 + 1.11 * (paceZ = z)) * expansion(z));
const reach = (z: number) => 1.11 * z - 0.11 * Math.log1p(z);
/** The path through mass `m` at redshift `z`, growing `speed` times the mean. */
export function haloPath(m: number, z: number, speed = 1): Path {
  const at = (m / 1e12) ** -0.1 - speed * PULL * reach(z);
  const root = (x: number) => 1 / Math.max(0.35, at + speed * PULL * reach(x));
  const ten = (y: number) => { const y2 = y * y, y4 = y2 * y2; return y4 * y4 * y2; };
  return { mass: x => 1e12 * ten(root(x)), slope: x => { const y = root(x); return speed * 46.1 * ten(y) * y * pace(x); } };
}
/** A halo's own speed of growth: early or late formers. */
export const growthSpeed = (n: Name) => Math.exp(LAW.growthSpread * normal(n, 0) - LAW.growthSpread ** 2 / 2);
/** Growth given from outside, as log10 mass at rising cosmic times (Gyr): the web's own trees. */
export function tablePath(times: ArrayLike<number>, logMass: ArrayLike<number>): Path {
  const n = times.length;
  const seek = (z: number) => { const t = ageAt(z); let i = 0; while (i < n - 2 && times[i + 1]! < t) i++; return { t, i }; };
  const rate = (i: number) => n < 2 ? 0 : (logMass[i + 1]! - logMass[i]!) / Math.log(times[i + 1]! / times[i]!);
  const mass = (z: number) => { const { t, i } = seek(z); return 10 ** (logMass[i]! + rate(i) * Math.log(Math.max(t, 0.05) / times[i]!)); };
  return { mass, slope: z => { const { t, i } = seek(z); return Math.max(0, mass(z) * Math.LN10 * rate(i) / (Math.max(t, 0.05) * 1e9)); } };
}

// --- the time ladder -------------------------------------------------------------
export const STEPS = 64;
const TOP = Math.log(21), DX = TOP / STEPS;
const Z = Float64Array.from({ length: STEPS + 1 }, (_, k) => Math.expm1(TOP - k * DX));
const T = Z.map(ageAt);
const TM = Float64Array.from({ length: STEPS }, (_, k) => (T[k]! + T[k + 1]!) / 2), ZM = TM.map(redshiftAt);
/** Edges of the ladder, Gyr after the start. */
export const TIMES: ArrayLike<number> = T;

export function efficiency(m: number, z: number) {
  const a = z / (1 + z), x = m / 10 ** (LAW.m1 + LAW.m1z * a + LAW.m1y * a * a), rise = Math.max(0, Math.min(1, (z - 3) / 6));
  return 2 * Math.max(0, LAW.e0 + LAW.ez * a) * 10 ** (LAW.early * rise) / (x ** -(LAW.b0 + LAW.bz * a + LAW.by * a * a) + x ** (LAW.c0 + LAW.cz * a));
}

/** Main sequence of star formation, Popesso et al. (2023): log Msun/yr, against mass and cosmic time. */
export function mainSequence(logM: number, t: number) {
  const m = Math.max(8.5, Math.min(11.5, logM)), s = (4.722 - 0.034 * t) * m - 0.1925 * m * m - 26.134 + 0.20 * t;
  return s + (logM < 8.5 ? logM - 8.5 : 0);
}
/** Oxygen, 12+log(O/H), from mass and star formation (Curti et al. 2020); lower above z = 3 (Curti et al. 2024). */
export function oxygen(logM: number, logSfr: number, z: number) {
  const x = logM - (10.11 + 0.56 * Math.max(-2.5, logSfr));
  return Math.max(6.6, 8.779 - 0.31 / 2.1 * Math.log10(1 + 10 ** (-2.1 * x)) - 0.04 * Math.min(z, 3) - 0.10 * Math.max(0, Math.min(z, 10) - 3));
}
export const SOLAR_OH = 8.69;

// Mean stars of a halo, from this same law without chance: what a satellite brings along.
let mean: Float64Array | undefined;
const HM = 60, HM0 = 8.5, HMD = 0.1;
export function forgetMeans() { mean = undefined; }
function meanStars(m: number, z: number) {
  if (!mean) {
    mean = new Float64Array(HM * (STEPS + 1));
    for (let i = 0; i < HM; i++) for (let k = 4; k <= STEPS; k += 4) {
      const p = haloPath(10 ** (HM0 + i * HMD), Z[k]!);
      let s = 1;
      for (let j = 0; j < k; j++) {
        const zm = (Z[j]! + Z[j + 1]!) / 2, h = p.mass(zm);
        if (Math.log10(h) > LAW.quiet + LAW.quietZ * Math.min(zm, 4)) break;
        s += BARYONS * p.slope(zm) * efficiency(h, zm) * (1 - LAW.returned) * (T[j + 1]! - T[j]!) * 1e9;
      }
      for (let q = 0; q < 4; q++) mean[i + HM * (k - q)] = Math.log10(s);
    }
  }
  const x = Math.max(0, Math.min(HM - 1.001, (Math.log10(m) - HM0) / HMD)), i = Math.floor(x);
  const k = Math.max(1, Math.min(STEPS, Math.ceil((TOP - Math.log1p(z)) / DX)));
  return 10 ** (mean[i + HM * k]! * (1 - x + i) + mean[i + 1 + HM * k]! * (x - i));
}

// --- things that fall in ---------------------------------------------------------
// Halo mergers per redshift (Fakhouri et al. 2010), in mass-ratio bins 0.4 dex wide.
const EDGE = Array.from({ length: 16 }, (_, j) => 10 ** (-0.4 * j));
const RATE = EDGE.slice(1).map((low, j) => {
  let s = 0;
  for (let i = 0; i < 40; i++) { const x = low * (EDGE[j]! / low) ** ((i + 0.5) / 40); s += x ** -0.995 * Math.exp((x / 9.72e-3) ** 0.263); }
  return 0.0104 * s * Math.log(EDGE[j]! / low) / 40;
});
const GROW = Float64Array.from({ length: STEPS }, (_, k) => (1 + ZM[k]!) ** 0.0993 * (Z[k]! - Z[k + 1]!));
export interface Arrival { name: Name; ratio: number; halo: number; z: number; t: number; merges: number; turn: number }
function poisson(mean: number, u: number) {
  if (mean > 60) return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal({ hi: 0, lo: (u * 4294967296) >>> 0 }, 3)));
  let p = Math.exp(-mean), s = p, k = 0;
  while (u > s && k < 200) { k++; p *= mean / k; s += p; }
  return k;
}
/** Every halo that falls into this one before `until` (Gyr), down to a mass ratio of 10^(-0.4 bins).
 * `least` leaves out smaller haloes, `keep` a random share, `alive` those merged by `until`; none changes the others. */
export function arrivals(n: Name, path: Path, until: number, { bins = 4, from = 0.8, least = 0, keep = 1, alive = false } = {}): Arrival[] {
  const out: Arrival[] = [];
  for (let k = 0; k < STEPS; k++) {
    if (T[k]! >= until) break;
    if (T[k + 1]! < from) continue;
    const z = ZM[k]!, m = path.mass(z), top = path.mass(Z[k + 1]!), rate = Math.exp(0.133 * Math.log(m / 1e12)) * GROW[k]!;
    const tdyn = LAW.sink * 0.216 * 0.1 * HUBBLE_GYR / expansion(z);
    for (let j = 0; j < bins; j++) {
      const hi = EDGE[j]!, lo = EDGE[j + 1]!;
      if (hi * top < least) break;
      const lane = 4096 + 64 * k + j, count = poisson(rate * RATE[j]!, uniform(n, lane));
      for (let i = 0; i < count; i++) {
        const slot = lane * 4096 + i;
        if (keep < 1 && uniform(n, slot) > keep) continue;
        const c = child(n, slot), ratio = 1 / (1 / lo - uniform(c, 0) * (1 / lo - 1 / hi)), t = T[k]! + uniform(c, 1) * (T[k + 1]! - T[k]!);
        if (t >= until) continue;
        // sinking time: Boylan-Kolchin, Ma & Quataert (2008)
        const turn = 0.3 + 0.6 * uniform(c, 2), merges = t + tdyn * ratio ** -1.3 / Math.log(1 + 1 / ratio) * Math.exp(1.9 * turn);
        if (alive && merges <= until) continue;
        const zi = redshiftAt(t), halo = ratio * path.mass(zi);
        if (halo < least) continue;
        out.push({ name: child(c, 3), ratio, halo, z: zi, t, merges, turn });
      }
    }
  }
  return out;
}

// --- the past ----------------------------------------------------------------------
/** Star formation history on the ladder. Radii are scale lengths of the disc the stars formed in. */
export interface Past {
  /** Steps filled; the last one may be cut short at the time asked for. */
  steps: number;
  /** Light today of the stars formed in each step, by age group and band, before dust; brought-in stars apart. Only when the past is kept. */
  light?: Float64Array; guests?: Float64Array;
  /** Metals of the stars of each step, log over solar. */
  iron?: Float64Array;
  /** Msun/yr formed in place; kpc; 12+log(O/H) of the gas; share born in the centre; surviving Msun brought by mergers. */
  rate: Float64Array; disc: Float64Array; oxygen: Float64Array; centre: Float64Array; brought: Float64Array;
}
const newPast = (): Past => ({ steps: 0, rate: new Float64Array(STEPS), disc: new Float64Array(STEPS), oxygen: new Float64Array(STEPS), centre: new Float64Array(STEPS), brought: new Float64Array(STEPS) });

export interface Merger { t: number; ratio: number; gas: number }
export interface Galaxy {
  name: Name; z: number; t: number;
  /** Own halo: mass (at infall for a satellite), growth Msun/yr. */
  halo: number; growth: number; host: number; satellite: boolean; infall: number;
  stars: number; sfr: number; smoothSfr: number; quietSince: number; offset: number;
  hi: number; h2: number; dust: number; oxygen: number; metals: number; gradient: number;
  /** Mass-weighted and r-light-weighted ages, Gyr. */
  age: number; lightAge: number;
  bulge: number; discScale: number; bulgeRadius: number; radius: number; gasScale: number;
  spin: number; speed: number; dispersion: number; settled: number; clumpy: number; thickness: number; spheroidAxis: number;
  arms: number; pitch: number; armStrength: number; flocculence: number; bar: number; barLength: number; ring: number; outerRing: number;
  blackHole: number; eddington: number; activeErg: number;
  last?: Merger; next?: Merger; disturbed: number; major: number;
  /** Luminosity by band, Lsun(r)-like units of F_nu, before and after dust (all directions averaged). */
  light: Record<Band, number>; seen: Record<Band, number>; av: number;
  /** The same light before dust, split by age of the stars: AGE_GROUPS rows of NB bands. */
  byAge: Float64Array;
  /** V magnitudes of the clouds the youngest stars sit in, and of the open disc. */
  birthAv: number;
  kind: Kind;
}
export type Kind = 'spiral' | 'barred spiral' | 'lenticular' | 'elliptical' | 'irregular' | 'clumpy' | 'compact' | 'merger' | 'disc';

export interface Ask { name: Name; path: Path; /** Gyr after the start. */ t: number; /** Gyr; when it fell into `host`. */ infall?: number; host?: number; past?: Past }

const smooth = (a: number, b: number, x: number) => { const f = Math.max(0, Math.min(1, (x - a) / (b - a))); return f * f * (3 - 2 * f); };
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
/** Ordered turning against random motion of the gas. Random motion with age: Uebler et al. (2019), molecular. */
const gasSpread = (z: number) => 10.9 + 11 * Math.min(z, 5);

const scratch = newPast(), partLight = new Float64Array(NB);
/** Age groups of the light, yr: ionising stars, those drifting out of the arms, those mixing in, the smooth rest. */
export const AGE_EDGES = [0, 1e7, 1e8, 1e9, Infinity] as const;
export const AGE_GROUPS = 4;
/** Pieces a step is cut into: the fast changes of the last 100 Myr are followed at 10, 30 and 100 Myr. */
const CUTS = [0, 1e7, 3e7, 1e8, 1e9, Infinity], GROUP_OF = [0, 1, 1, 2, 3];

/** Time in which molecular gas turns to stars, Gyr (Tacconi et al. 2018; shorter in dwarfs, as xCOLD GASS finds). */
function moleculeTime(logM: number, z: number, offset: number) {
  return 10 ** (0.09 - 0.62 * Math.log10(1 + Math.min(z, 6)) - 0.44 * offset + 0.2 * (Math.max(8.5, logM) - 10.5));
}

export function galaxy(ask: Ask): Galaxy {
  const { name: n, path, t: now } = ask, past = ask.past ?? scratch;
  const infall = ask.infall ?? Infinity, z = redshiftAt(now);
  const own = LAW.own * normal(n, 1), limit = LAW.quietSpread * normal(n, 2), spinN = normal(n, 4);
  const fallen = infall < now, zIn = fallen ? redshiftAt(infall) : z;
  const haloNow = path.mass(zIn);
  const events = arrivals(n, path, Math.min(now, infall)).sort((a, b) => a.merges - b.merges);

  let stars = 1, bulge = 0, bulgeR = 0.1, quietAt = Infinity, quietTau = 1, e = 0;
  let last: Merger | undefined, ageSum = 0, major = 0;
  const steps = Math.min(STEPS, Math.max(1, Math.ceil((TOP - Math.log1p(z)) / DX - 1e-9)));
  past.steps = steps;
  let before = -1;
  let sfr = 0, rd = 0.1, oh = 7;

  const base = (tt: number, zz: number, h: number) =>
    BARYONS * (tt > infall ? path.slope(zIn) * thinning(zz, zIn) : path.slope(zz)) * efficiency(h, zz) *
    10 ** (own + LAW.slow * flicker(n, 16, tt, LAW.slowGyr) - LAW.slow ** 2 * 1.151);
  const alive = (tt: number) => tt <= quietAt ? 1 : Math.max(0.004, Math.exp(-(tt - quietAt) / quietTau));

  for (let k = 0; k < steps; k++) {
    const t0 = T[k]!, t1 = Math.min(T[k + 1]!, now), dt = t1 - t0, cut = t1 < T[k + 1]!, tm = cut ? (t0 + t1) / 2 : TM[k]!, zm = cut ? redshiftAt(tm) : ZM[k]!, z1 = cut ? z : Z[k + 1]!;
    const zh = tm > infall ? zIn : zm, h = path.mass(zh);
    // does it fall quiet in this step?
    if (quietAt === Infinity) {
      const over = Math.log10(path.mass(t1 > infall ? zIn : z1)) - (LAW.quiet + LAW.quietZ * Math.min(z1, 4) + limit);
      if (over > 0) {
        quietAt = before < 0 && over !== before ? t0 + dt * Math.min(1, -before / (over - before)) : t0;
        quietTau = LAW.quietGyr * (1 + zm) ** -1 * 10 ** (0.2 * normal(n, 5));
      }
      before = over;
      if (infall < t1) {
        const w = LAW.wait * (1 + zIn) ** LAW.waitZ * (Math.max(stars, 1e7) / 1e10) ** LAW.waitMass * (0.4 + 1.2 * uniform(n, 6));
        if (infall + w < t1 && infall + w < quietAt) { quietAt = infall + w; quietTau = LAW.endGyr; }
      }
    }
    sfr = base(tm, zm, h);
    if (t1 > quietAt) {
      // mean of the decay over the step
      const a = Math.max(t0, quietAt), free = Math.max(0, quietAt - t0);
      const end = Math.exp(-(t1 - quietAt) / quietTau), start = Math.exp(-(a - quietAt) / quietTau);
      sfr *= Math.max(0.004, (free + quietTau * (start - end)) / dt);
    }
    const logM = Math.log10(stars), order = 1.2 * v200(h, zh) / gasSpread(zm), settled = logistic(Math.log(order / 5) / 0.28);
    rd = LAW.size * r200(Math.min(h, 10 ** LAW.sizeTop * (h / 10 ** LAW.sizeTop) ** 0.3), zh) * (1 + zm) ** LAW.sizeZ * 10 ** (LAW.sizeSpread * spinN - 0.14 * smooth(9.4, 8, logM));
    oh = oxygen(logM + 0.1, Math.log10(Math.max(1e-6, sfr)), zm);
    // unsettled, massive discs feed gas and clumps to the centre
    const centre = Math.min(0.6, LAW.inward * (1 - settled) * smooth(9, 10.5, logM) + 0.05 * smooth(9.5, 11, logM));
    let made = sfr * (1 - LAW.returned) * dt * 1e9, brought = 0;
    past.rate[k] = sfr; past.disc[k] = rd; past.oxygen[k] = oh; past.centre[k] = centre;
    const inner = made * centre;
    if (inner > 0) {
      const r = LAW.dense * rd;
      bulgeR = bulge > 0 ? (bulge + inner) / (bulge / bulgeR + inner / r) : r;
      bulge += inner;
    }
    stars += made;
    // countless small companions, too small to follow one by one, puff up a quiet galaxy as its halo grows
    if (t0 > quietAt && t0 < infall) bulgeR *= (path.mass(t1 > infall ? zIn : z1) / path.mass(Z[k]!)) ** LAW.puff;
    // a gas-rich disc that falls quiet on its own shrinks into a dense knot first (red nuggets)
    if (quietAt >= t0 && quietAt < t1 && !(quietAt > infall)) {
      const wet = Math.min(0.85, 0.9 * sfr * moleculeTime(logM, zm, 0) * 1e9 / stars + 0.12), sunk = wet * (stars - bulge), r = 0.3 * rd;
      if (sunk > 0) { bulgeR = (bulge + sunk) / (bulge / bulgeR + sunk / r); bulge += sunk; }
    }
    ageSum += made * tm;
    while (e < events.length && events[e]!.merges < t1) {
      const x = events[e++]!, m2 = meanStars(x.halo, x.z) * 10 ** (LAW.own * normal(x.name, 1)) * 1.15, mu = Math.min(1, m2 / stars);
      if (mu < 0.003) continue;
      const kept = m2 * (1 - LAW.icl * smooth(12.8, 14, Math.log10(h)));
      const gas = Math.min(0.9, sfr * moleculeTime(logM, zm, 0) * 1e9 * 2 / stars);
      // violent mixing turns discs to spheroids, less so when gas rebuilds them (Hopkins et al. 2009)
      const hit = Math.min(1, LAW.destroy * mu ** 1.1 * (1 - 0.8 * Math.min(1, gas))) * (stars - bulge);
      const flash = Math.min(0.5, gas * 0.5 * mu) * stars * 0.4;
      const r1 = bulge > 0 ? (bulge + hit) / (bulge / bulgeR + hit / (0.9 * rd)) : 0.9 * rd, m1 = bulge + hit, r2 = r1 * mu ** 0.56 + 0.02;
      const sum = m1 + kept;
      if (sum > 0) {
        // small dry companions are torn apart outside and bring no binding: size grows as mass squared;
        // equals bring their own. New stars from gas sink and tighten it.
        const energy = m1 * m1 / r1 + kept * kept / r2 * smooth(0.2, 1, mu);
        // what is torn off on the way still heats the rest
        const all = m1 + 0.5 * (kept + m2);
        bulgeR = Math.max(0.05, all * all / energy) / (1 + 2.5 * flash / sum);
      }
      bulge += hit + kept + flash; stars += kept + flash;
      ageSum += kept * tm * 0.8 + flash * tm;
      brought += kept;
      past.rate[k] = past.rate[k]! + flash / ((1 - LAW.returned) * dt * 1e9);
      if (mu > 0.25) major++;
      if (!last || mu > 0.1 || last.ratio < 0.1) last = { t: x.merges, ratio: mu, gas };
    }
    past.brought[k] = brought;
  }

  // --- the moment asked for -----------------------------------------------------
  const logM = Math.log10(stars), zh = fallen ? zIn : z;
  const smoothSfr = base(now, z, haloNow) * alive(now);
  const wild = LAW.fast * (1 + 0.9 * smooth(3, 7, z) + 0.5 * smooth(9, 7.5, logM));
  const burst = (tt: number) => 10 ** (wild * flicker(n, 24, tt, LAW.fastGyr) - wild * wild * 1.151);
  // gas-rich pairs light up near each pass and when they join
  const upcoming = events.find(x => x.merges >= now && x.merges - now < 1.2 && x.ratio > 0.05);
  let next: Merger | undefined;
  if (upcoming) next = { t: upcoming.merges, ratio: Math.min(1, meanStars(upcoming.halo, upcoming.z) / stars), gas: 0 };
  const flare = (tt: number) => (last && last.ratio > 0.08 ? 7 * last.ratio * Math.min(1, 2 * last.gas) * Math.exp(-Math.abs(tt - last.t) / 0.12) : 0) +
    (next && next.ratio > 0.08 && quietAt > now ? 2 * next.ratio * Math.exp(-Math.abs(tt - next.t) / 0.2) : 0);
  sfr = smoothSfr * burst(now) * (1 + flare(now));
  // gas from old stars keeps quiet galaxies faintly alive
  sfr = Math.max(sfr, stars * 10 ** (-12.6 + 0.4 * normal(n, 7)));
  const offset = Math.log10(sfr) - mainSequence(logM, now);
  oh = oxygen(logM, Math.log10(Math.max(sfr, 10 ** (mainSequence(logM, now) - 0.7))), z) + 0.05 * normal(n, 8);

  const order = 1.2 * v200(haloNow, zh) / gasSpread(z), settled = logistic(Math.log(order / 5) / 0.28);
  const spread = LAW.sizeSpread;
  // gas
  const h2 = sfr * moleculeTime(logM, z, Math.max(-1.6, offset)) * 1e9 * 10 ** (0.2 * normal(n, 29));
  const hi = stars * 10 ** (atomic(logM) + 0.45 * Math.max(-2.2, Math.min(0.8, offset)) + 0.35 * spinN + 0.35 * normal(n, 9)) * (1 + Math.min(z, 4)) ** 1.1;
  const gas = hi + h2, share = h2 / Math.max(1, stars + h2);
  const dg = Math.min(0.02, 10 ** -2.21 * 10 ** (oh - SOLAR_OH + 0.6 * Math.min(0, oh - 8.6)));
  const dust = LAW.dustScale * dg * (h2 + 0.2 * hi) * (offset < -1 ? 0.5 : 1);

  const quietness = smooth(-0.7, -1.4, offset);
  // light, ages and size from the whole past
  const byAge = new Float64Array(AGE_GROUPS * NB);
  past.light?.fill(0); past.guests?.fill(0);
  let mass = 0, ironSum = 0, discMass = 0, logR = 0, discLight = 0, logRL = 0, ageL = 0;
  // total metals of the stars; the direct oxygen scale runs up to 0.3 dex low in big galaxies
  const rich = 0.5 * smooth(9.6, 11.2, logM) + 0.1 * normal(n, 31), iron = (o: number) => Math.max(-2, 1.15 * (o - SOLAR_OH) + rich);
  for (let k = 0; k < steps; k++) {
    const t0 = T[k]!, t1 = Math.min(T[k + 1]!, now), r = past.rate[k]!, fe = iron(past.oxygen[k]!);
    const old = (now - t0) * 1e9, young = Math.max(0, now - t1) * 1e9;
    let L = 0;
    if (past.iron) past.iron[k] = fe;
    for (let i = 0; i < 5; i++) {
      const a = Math.max(young, CUTS[i]!), b = Math.min(old, CUTS[i + 1]!);
      if (b <= a) continue;
      const tt = now - (CUTS[i]! + CUTS[i + 1]!) / 2e9;
      let rate = i < 3 ? r * burst(tt) * (1 + flare(tt)) : r;
      if (i === 0) rate = Math.max(rate, 0.6 * sfr);
      partLight.fill(0); addLight(rate, a, b, fe, partLight);
      const row = GROUP_OF[i]! * NB;
      for (let q = 0; q < NB; q++) byAge[row + q]! += partLight[q]!;
      if (past.light) for (let q = 0, o = k * AGE_GROUPS * NB + row; q < NB; q++) past.light[o + q]! += partLight[q]!;
      if (i) L += partLight[4]!;
    }
    // stars brought in are old and poor in metals
    if (past.brought[k]!) {
      partLight.fill(0); addLight(past.brought[k]! / 0.6 / 1e9, Math.max(old, 2e9), Math.max(old, 2e9) + 1e9, Math.min(-0.3, fe - 0.3), partLight);
      for (let q = 0; q < NB; q++) byAge[3 * NB + q]! += partLight[q]!;
      if (past.guests) for (let q = 0; q < NB; q++) past.guests[q]! += partLight[q]!;
      L += partLight[4]!;
    }
    const m = r * (old - young) * (1 - LAW.returned), d = m * (1 - past.centre[k]!), R = Math.log(past.disc[k]!);
    mass += m + past.brought[k]!; ironSum += m * fe + past.brought[k]! * (fe - 0.35);
    discMass += d; logR += d * R; discLight += L; logRL += L * R; ageL += L * (now - (t0 + t1) / 2);
  }
  const bt = Math.max(0.01, Math.min(0.99, bulge / stars));
  // stars move outward a little with time: half way between birth place and light today
  const discScale = Math.exp(0.5 * logR / Math.max(1, discMass) + 0.5 * logRL / Math.max(1e-9, discLight)) * 1.12;
  // no spheroid outgrows the dense heart of its halo
  // (and a small bulge stays well inside its disc)
  const widest = Math.min(0.04 * r200(haloNow, zh), discScale * (0.25 + 3 * Math.max(0, bt - 0.2) / (1.001 - bt))), bulgeRadius = Math.max(0.08, bulgeR / (1 + (bulgeR / widest) ** 3) ** (1 / 3) * 10 ** (0.05 * normal(n, 10)));
  // half-light radius of disc plus bulge: within 4 % of the sum of the two profiles
  const radius = halfRadius(bt, 1.678 * discScale, bulgeRadius);
  const gasScale = discScale * 1.25;

  // dust and stars mixed in one layer, seen from all sides: a deep column hides its far side and
  // greys, it does not redden without end. Young stars sit in clouds of their own as well.
  const tau = dust * KAPPA / (2 * Math.PI * (1000 * gasScale) ** 2) * 1.7;
  // A tenth of every view is open: gas is torn.
  const layer = (t: number) => t > 1e-4 ? -2.5 * Math.log10(0.1 - 0.9 * Math.expm1(-t) / t) : 0;
  const av = layer(tau);
  // young light hidden, by stellar mass (Whitaker et al. 2017), later in the first two Gyr; follows this galaxy's own dust
  const hidden = 1 / (1 + 1.96e9 * Math.exp(-2.277 * (logM - 0.12 * Math.max(0, z - 4))));
  const birth = Math.min(6, -2.5 * Math.log10(1 - Math.min(0.996, hidden)) * 10 ** (0.12 * normal(n, 33))) * (1 - 0.6 * quietness) / REDDENING[0]!;
  const light = {} as Record<Band, number>, seen = {} as Record<Band, number>;
  BAND_NAMES.forEach((b, i) => {
    const first = byAge[i]!, rest = byAge[NB + i]! + byAge[2 * NB + i]! + byAge[3 * NB + i]!;
    light[b] = rest + first;
    seen[b] = rest * 10 ** (-0.4 * layer(tau * REDDENING[i]!)) + first * 10 ** (-0.4 * birth * REDDENING[i]!);
  });

  // form
  const gasRich = Math.min(1, gas / (gas + stars)), dead = quietness;
  const clumpy = (1 - dead) * (1 - 0.5 * settled) * Math.min(1, 1.5 * share * 10 ** (0.25 * normal(n, 32)));
  const shaken = (m: Merger | undefined, span: number) => m && m.ratio > 0.05 ? Math.min(1, 2.2 * m.ratio ** 0.6) * Math.exp(-(((now - m.t) * (1 + z) ** 0.9 / span) ** 2)) : 0;
  const disturbed = Math.max(shaken(last, 0.6), shaken(next, 0.45));
  const disc = bt < 0.7, uBar = uniform(n, 11);
  const barChance = LAW.barTop * settled * smooth(8.6, 10.6, logM) ** 0.7 * (1 - 0.55 * share) * (1 - 0.6 * bt) * (1 - 0.8 * disturbed) * smooth(-1, 13, now);
  // small and restless discs only manage weak ones
  const bar = disc && uBar < barChance ? (0.35 + 0.6 * (1 - uBar / Math.max(1e-6, barChance))) * (0.3 + 0.7 * smooth(8.8, 10, logM)) * (1 - 0.75 * clumpy) : 0;
  const armed = disc && dead < 0.5 && settled > 0.4 && logM > 8.8 && uniform(n, 12) < smooth(8.8, 10.1, logM) * smooth(0.35, 0.75, settled) * Math.max(0.12, 1 - 1.3 * clumpy);
  const a = uniform(n, 13), arms = !armed ? 0 : a < 0.62 + 0.1 * Number(disturbed > 0.2) ? 2 : a < 0.8 ? 3 : a < 0.92 ? 4 : a < 0.96 ? 1 : 5;
  const u = v200(haloNow, zh) * 1.25;
  const blackHole = 10 ** (0.45 * normal(n, 14)) * (2e-4 * stars * smooth(8, 10.5, logM) + 0.0035 * bulge * smooth(9.3, 10.8, Math.log10(1 + bulge))) + 100;
  const ledd = 10 ** (-3.1 + 0.75 * flicker(n, 28, now, 0.02) + 0.5 * normal(n, 15) + 0.35 * Math.max(-2, Math.min(1, offset)) + 0.28 * Math.min(z, 5));
  const eddington = Math.min(3, ledd);
  const kind: Kind = disturbed > 0.55 ? 'merger' : !disc ? (settled > 0.5 || logM > 10 || dead > 0.5 ? 'elliptical' : 'compact')
    : dead > 0.5 ? (settled > 0.35 ? 'lenticular' : 'elliptical') : arms === 0 ? (clumpy > 0.33 ? 'clumpy' : logM > 9.4 && settled > 0.5 ? 'disc' : 'irregular')
      : bar ? 'barred spiral' : 'spiral';
  return {
    name: n, z, t: now, halo: haloNow, growth: fallen ? 0 : path.slope(z), host: ask.host ?? haloNow, satellite: fallen, infall: fallen ? infall : 0,
    stars, sfr, smoothSfr, quietSince: Math.max(0, now - quietAt), offset, hi, h2, dust, oxygen: oh, metals: ironSum / Math.max(1, mass),
    gradient: logM < 9 ? -0.02 / discScale : -0.12 / (1.678 * discScale) * settled,
    age: now - ageSum / stars, lightAge: ageL / Math.max(1e-9, discLight), bulge: bt, discScale, bulgeRadius, radius, gasScale,
    spin: 0.035 * 10 ** (spread * spinN), speed: u, dispersion: gasSpread(z), settled, clumpy,
    thickness: Math.max(0.09, Math.min(0.6, (0.05 + 1.55 / order + 0.08 * smooth(10, 8.5, logM)) * 10 ** (0.12 * normal(n, 17)))),
    spheroidAxis: Math.max(0.35, Math.min(0.98, 0.72 + 0.12 * normal(n, 18) + 0.08 * smooth(11, 11.6, logM))),
    arms, pitch: 8 + 10 * gasRich + 9 * uniform(n, 19) + 3 * (1 - bt), armStrength: arms ? 0.45 + 0.5 * uniform(n, 20) : 0,
    flocculence: Math.min(1, 0.1 + 0.6 * gasRich + 0.3 * uniform(n, 21)),
    bar, barLength: bar ? discScale * (0.9 + 0.7 * uniform(n, 22)) : 0,
    ring: settled > 0.6 && uniform(n, 23) < 0.10 + 0.3 * Number(bar > 0) * smooth(9.8, 10.6, logM) ? 0.4 + 0.5 * uniform(n, 26) : 0,
    outerRing: settled > 0.6 && logM > 9.8 && uniform(n, 27) < 0.05 + 0.08 * Number(bar > 0) ? 0.4 + 0.5 * uniform(n, 30) : 0,
    blackHole, eddington, activeErg: 1.26e38 * blackHole * eddington, last, next, disturbed, major, light, seen, av, byAge, birthAv: birth, kind,
  };
}
/** Dust: V optical depth per Msun/pc^2 of dust, the renderer's value (gas.json tauPerSigma over dgSolar). */
const KAPPA = 7.3;
/** A satellite's halo stands still; what still cools onto it thins as the mean infall does. */
const thinning = (z: number, zIn: number) => (1 + 1.11 * z) * expansion(z) / ((1 + 1.11 * zIn) * expansion(zIn));
/** Median HI over stars today, log: xGASS medians as the renderer keeps them, straight on below 10^9. */
function atomic(logM: number) {
  return logM < 9 ? -0.09 - 0.35 * (Math.max(6.5, logM) - 9) : -0.09 - 0.62 * (logM - 9);
}
function halfRadius(b: number, d: number, s: number) {
  // share inside r: disc 1-(1+x)e^-x, spheroid r^2/(r^2+0.6 r s+...) close to a de Vaucouleurs law
  let lo = Math.min(d, s) * 0.5, hi = Math.max(d, s) * 1.01;
  for (let i = 0; i < 12; i++) {
    const r = Math.sqrt(lo * hi), x = 1.678 * r / d, q = (r / s) ** 1.1, f = (1 - b) * (1 - (1 + x) * Math.exp(-x)) + b * q / (1 + q);
    if (f < 0.5) lo = r; else hi = r;
  }
  return Math.sqrt(lo * hi);
}
export { newPast };
/** A past that also keeps its light step by step, for `formation`. */
export const newLitPast = (): Past => ({ ...newPast(), light: new Float64Array(STEPS * AGE_GROUPS * NB), guests: new Float64Array(NB), iron: new Float64Array(STEPS) });
/** AB magnitude difference of two bands: colours, after dust. */
export const colour = (g: Galaxy, a: Band, b: Band, bare = false) => -2.5 * Math.log10((bare ? g.light : g.seen)[a] / (bare ? g.light : g.seen)[b]);
/** Absolute AB magnitude (r of the Sun 4.65). */
export const magnitude = (g: Galaxy, b: Band, bare = false) => 4.65 - 2.5 * Math.log10((bare ? g.light : g.seen)[b]);
