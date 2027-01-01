import * as det from '../../../../../core/math/det';
import type { Kiloparsecs, Radians, HydrogenPerCm3, SolarMasses, PhotonsPerSecond, SolarMassesPerYear, Fraction } from '../../laws/types';
/**
 * Every young nebula of a galaxy, drawn once from its star formation (laws and sources: chain.ts). A list of numbers, not
 * of grids: some tens of bytes per region. The renderer takes its biggest regions from here, its explosions, and what is
 * left as a mean; the census tool (tools/objects/nebula-census) counts it all.
 */
import { stellarBudget } from '../galaxy-model';
import { birthplace, clump, sceneDust } from '../gas/birthplace';
import { molecularSite } from '../gas/clouds';
import type { AnalyticDiscGas } from '../gas/field';
import { ABSORBED_PER_SFR, absorbedRate } from '../gas/light/ionisation';
import { MILKY_WAY } from '../../catalogue/milky-way';
import { MYR_PER_KPC_PER_KMS } from '../../../../../core/physics/dynamics/units';
import { oh12 } from '../gas/light/metallicity';
import { verticalAt } from '../gas/flow/vertical';
import { smoothstep01, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalYoungMidplaneZ } from '../../subsystems/disc/warp';
import { dearSteps } from '../../../../../core/tape/dear';
import { atOnce } from '../../slices';
import { burst, PATCHES, stream, WIDE } from './bunch';
import * as L from './chain';
import { blastAge, firstEvent, windAge, type CensusSelection } from './census-selection';
import { beforeBirth, clusterBirths, eachHeavyStar, four, hasBirthCloud, hasYoungStars } from './recruits';

type V3 = [number, number, number];
const gauss = (u: number, v: number) => Math.sqrt(-2 * det.log(u)) * det.cos(2 * Math.PI * v);

export interface Complex {
  slot: number; generation: number;
  msun: SolarMasses; ageMyr: number;
  rank: number;
  r: Kiloparsecs; phi: Radians; zPc: number;
  at: V3; moved: V3;
  wanderPc: number;
  cloudMsun: number; cloudPc: number; cloudN: HydrogenPerCm3; discN: HydrogenPerCm3; top: SolarMasses; logZ: number;
  ridge: number;
  surge: number;
}
export interface Region {
  complex: number;
  at: V3; radiusPc: number;
  q: PhotonsPerSecond; held: PhotonsPerSecond; ageMyr: number; msun: SolarMasses; clusters: number;
  star: SolarMasses; n: HydrogenPerCm3;
  members: Member[];
}
export interface Member { k: number; star: SolarMasses; rank: number; msun: SolarMasses; ageMyr: number; at: V3 }
export interface Blast { complex: number; at: V3; ageKyr: number; msun: SolarMasses }
export interface Census {
  complexes: Complex[]; regions: Region[]; blasts: Blast[];
  clouds: { complex: number; msun: SolarMasses; radiusPc: number; active: boolean; reflects: boolean }[];
  holes: { complex: number; radiusPc: number }[];
  wolfRayet: { complex: number; at: V3; msun: SolarMasses; sinceMyr: number }[];
  sfr: SolarMassesPerYear; q: PhotonsPerSecond; qOf: PhotonsPerSecond[]; scale: number; leaked: Fraction;
  faintQ: number; faintCount: number;
  ccRate: number; iaRate: number;
  slots: number; stars: number;
}
export const Q_LIMIT = 1e47;
const HOSTS = 24;

export function birthChance(ctx: GalaxyStructureContext, column: number, radius: number) {
  const p = ctx.params, q = p.quenchRadius ?? 0, open = (x: number | undefined) => Math.min(Math.max(x ?? 0, 0), 1);
  const quench = 1 - smoothstep01(0, 0.22, q) * (1 - 1 / (1 + det.exp(-(radius - q) / 0.16)));
  const hot = smoothstep01(0, .18, p.bulge) * (1 - smoothstep01(0, .4, p.nuclearRing ?? 0));
  const formation = 1 - hot * (1 - smoothstep01(.65, 1.6, radius / Math.max(.06, p.bulgeSize)));
  const shear = smoothstep01(.3, 1, p.bar) * (1 - smoothstep01(.35, .95, radius / Math.max(.25, p.barLen)));
  const edge = smoothstep01(1.05, 2.35, radius), stir = Math.max(open(p.collisionalRing), open(p.ramPressure), open(p.polarRing), smoothstep01(0, .45, p.mergerSep ?? 0));
  return (.00001 + .99999 * formation) * column / (column + 5) * quench * (1 - .86 * shear * (1 - ctx.wEllip)) * (1 - .94 * edge * (1 - stir));
}

// source: Anderson+2019 (30 pc scale height in 54 pc rms gas)
export const BIRTH_HEIGHT = 0.5;
// source: ESTIMATE, dense clump placement count
const DENSE = 1200;

const WIDE_TRIES = 12, NEAR_TRIES = 8, NEAR_KPC = 0.12;
const WIDE_MOST = 5;
interface Birth { surge: number; share: number; settle: () => { x: number; y: number } }
function birthOf(seed: number, slot: number, r: number, phi: number, w: number, hand: 1 | -1): Birth {
  const next = stream(seed, slot), wide = L.armSpread(r), myr = -w * L.CYCLE;
  const at = pick(seed, next, r * det.cos(phi), hand * r * det.sin(phi), myr, WIDE_TRIES, wide, 0, WIDE);
  let near: { readonly x: number; readonly y: number } | undefined;
  return { surge: at.high, share: at.mean, settle: () => {
    if (!near) { const { x, y } = pick(seed, next, at.x, at.y, myr, NEAR_TRIES, NEAR_KPC, WIDE, PATCHES.length); near = { x, y: hand * y }; }
    return near;
  } };
}
function pick(seed: number, next: () => number, x: number, y: number, myr: number, tries: number, scatter: number, from: number, to: number) {
  let all = 0, sx = 0, sy = 0, sv = 0, sum = 0;
  for (let j = 0; j < tries; j++) {
    const g = Math.sqrt(-2 * det.log(next())) * scatter,
      a = 2 * Math.PI * next(),
      dx = g * det.cos(a),
      dy = g * det.sin(a),
      v = burst(seed, x + dx, y + dy, myr, from, to),
      e = v / -det.log(next()),
      p = e * e * e * e * e;
    sum += v; all += p; sx += p * dx; sy += p * dy; sv += p * v;
  }
  return { x: x + sx / all, y: y + sy / all, high: sv / all, mean: sum / tries };
}

export const SLOTS_KEPT = 16384;
const SAMPLE = 4096;
const NONE = {} as never;
// source: OURS, a galaxy of the Milky Way's mass takes 9 to 16 s of processor for its complexes; whoever draws them may rest after this many
const BATCH = 64;
interface Chance { site: ReturnType<typeof molecularSite>; born: Birth; column: number; top: number; hi: number; chance: number }
const looks = new WeakMap<AnalyticDiscGas, { key: string; look: Chance[] }>();

export type Wanted = number | 'regions' | Share | CensusSelection;
export interface Share { readonly part: number; readonly of: number }
const isSelection = (wanted: Wanted | undefined): wanted is CensusSelection => typeof wanted === 'object' && 'complex' in wanted;
const inShare = (slot: number, wanted: Exclude<Wanted, CensusSelection>) => typeof wanted === 'object' ? slot % wanted.of === wanted.part : wanted === 'regions' || slot === wanted;
export function* complexSteps(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, sfr: number, only = Infinity, wanted?: Wanted): Generator<void, { list: Complex[]; slots: number }> {
  const selection = isSelection(wanted) ? wanted : undefined, sharing = isSelection(wanted) ? undefined : wanted;
  const seed = gas.frame.params.seed >>> 0, k = gas.kpcPerUnit, pc = 1 / (1000 * k), t = gas.tables, now = ctx.params.stellarTimeMyr ?? 0;
  const cycleMass = sfr * 1e6 * L.CYCLE, list: Complex[] = [];
  const rdKpc = Math.max(0.05, t.profiles.rd);
  const sigmaSfr = sfr / (2 * Math.PI * rdKpc * rdKpc);
  const want = Math.min(cycleMass, L.boundClusterShare(sigmaSfr) * stellarBudget(ctx.params).stellarMass);
  const epochMass = want * (L.CLOUD_ALL / L.CYCLE);
  if (!(epochMass >= 2 * L.COMPLEX_MIN)) return { list, slots: 0 };
  const effectiveSfr = want === cycleMass ? sfr : want / (1e6 * L.CYCLE);
  const topCap = Math.max(L.CLUSTER_MIN, L.maxClusterMass(effectiveSfr, sigmaSfr));
  const efficiency = Math.min(0.3, effectiveSfr * 1e6 * L.CLOUD_ALL / (L.CLOUD_SHARE * t.mH2));
  const least0 = L.meanMass(L.COMPLEX_MIN, Math.min(epochMass, 4 * L.COMPLEX_MIN));
  const chance = (i: number, least = 0): Chance | null => {
    const site = molecularSite(gas, i, seed), column = Math.max(0, gas.sigma('H2', site.r, site.phi)), base = birthChance(ctx, column, site.r / k);
    if (base * WIDE_MOST < least) return null;
    const w = four(seed, i, 1)[2], born = birthOf(seed, i, site.r, site.phi, w, ctx.hand);
    const top = Math.min(L.clusterTop(column * 1e6 * effectiveSfr / t.mH2 * born.surge), topCap);
    const hi = Math.min(epochMass, Math.max(4 * L.COMPLEX_MIN, L.COMPLEX_OVER_CLUSTER * top));
    return { site, born, column, top, hi, chance: born.share * base * least0 / L.meanMass(L.COMPLEX_MIN, hi) };
  };
  const lookKey = JSON.stringify([sfr, ctx.params]), before = looks.get(gas), look = before?.key === lookKey ? before.look : new Array<Chance>();
  if (!look.length) {
    for (let i = 0; i < SAMPLE; i++) { if (!(i % BATCH)) yield; look.push(chance(i)!); }
    looks.set(gas, { key: lookKey, look });
  }
  const best = look.map(x => x.chance).sort((x, y) => y - x)[SAMPLE >> 7]!;
  if (!(best > 0)) return { list, slots: 0 };
  const B = want * SAMPLE / look.reduce((s, x) => s + x.chance * det.log(x.hi / L.COMPLEX_MIN), 0);
  const slots = Math.min(4e6, Math.max(SLOTS_KEPT, Math.ceil(0.65 * B * best / L.COMPLEX_MIN))), sun = Math.min(1, Math.max(0, ctx.params.localIsm ?? 0));
  const pattern = gas.model.sample('omega', ctx.rCorotation * k), drift = (r: number) => -ctx.winding * (gas.model.sample('omega', r) - pattern) / MYR_PER_KPC_PER_KMS;
  const chosen = new Set<number>();
  let end = Math.min(Math.max(only, SWEEPERS), slots);
  for (let slot = 0, G = 0; slot < end; slot++) {
    if (!(slot % BATCH)) yield;
    const [u, , w, x] = four(seed, slot, 1);
    G -= det.log(u);
    const phase = w * L.CYCLE + now, generation = Math.floor(phase / L.CYCLE), ageMyr = phase - generation * L.CYCLE;
    if (slot >= SWEEPERS && (selection ? !selection.complex(slot, generation, ageMyr)
      : sharing !== undefined && (typeof sharing !== 'number' && ageMyr > oldestRegionMyr || !inShare(slot, sharing)))) continue;
    const { site, born, column, top, hi, chance: p } = look[slot] ?? chance(slot, slot < SLOTS_KEPT ? 0 : G * L.COMPLEX_MIN / B) ?? NONE;
    if (!site) continue;
    let msun = 1 / (G / (B * Math.max(p, 1e-30)) + 1 / hi);
    if (msun < L.COMPLEX_MIN && slot >= SLOTS_KEPT) continue;
    const solarPlace = sun > 0 ? born.settle() : undefined;
    if (solarPlace) msun *= 1 - sun * (1 - smoothstep01(1.2, 1.6, det.hypot(solarPlace.x - MILKY_WAY.r0Kpc, solarPlace.y)));
    const cloudMsun = L.cloudMass(msun, efficiency, L.cloudTop(column)), cloudPc = L.cloudRadius(cloudMsun);
    const birth = { slot, generation, msun, ageMyr, top, cloudPc };
    if (selection && selection.complex(slot, generation, ageMyr) && msun >= L.COMPLEX_MIN) {
      const match = firstEvent(selection, birth, seed, () => {
        const { x, y } = solarPlace ?? born.settle();
        return oh12(t.profiles, det.hypot(x, y)) - 8.69;
      });
      if (match) {
        chosen.add(slot);
        end = Math.min(end, Math.max(SWEEPERS, slot + 1));
      } else if (selection.hole?.(birth)) chosen.add(slot);
    }
    if (selection && slot >= SWEEPERS && !chosen.has(slot)) continue;
    const { x: sx, y: sy } = solarPlace ?? born.settle();
    const rKpc = det.hypot(sx, sy), phi = det.atan2(sy, sx), radius = rKpc / k;
    const [a, b, c, d] = four(seed, slot, 2 + 8 * generation), layer = verticalAt(t.vertical, rKpc);
    const zPc = gauss(a, b) * layer.H2.rms * BIRTH_HEIGHT;
    const free = ageMyr * smoothstep01(3, L.CLOUD_ALL, ageMyr), turn = drift(rKpc) * free;
    const [e, f, g, h] = four(seed, slot, 3 + 8 * generation), speed = (.007 + .014 * x) * free / k;
    const z0 = evalYoungMidplaneZ(ctx, radius, phi) + zPc * pc, y0 = radius * det.sin(phi), x0 = radius * det.cos(phi);
    const at: V3 = [radius * det.cos(phi + turn) + gauss(c, d) * speed, radius * det.sin(phi + turn) + ctx.hand * gauss(e, f) * speed, z0 + gauss(g, h) * speed * .32];
    list.push({ slot, generation, msun, rank: 100 / (1 + slot), ageMyr, r: rKpc, phi: phi, zPc, at,
      moved: [at[0] - x0, at[1] - y0, at[2] - z0],
      wanderPc: speed / pc * det.hypot(gauss(c, d), gauss(e, f), .32 * gauss(g, h)), cloudMsun, cloudPc,
      cloudN: L.cloudDensity(cloudMsun),
      discN: Math.max(0.05, (column / layer.H2.rms + gas.sigma('HI', rKpc, phi) / layer.HI.rms) / Math.sqrt(2 * Math.PI) * L.H_PER_MSUN_PC3 * det.exp(-0.5 * det.whole((zPc / layer.HI.rms), 2))),
      top, logZ: oh12(t.profiles, rKpc) - 8.69, ridge: site.ridge, surge: born.surge });
  }
  const dust = sceneDust(ctx);
  for (const [n, c] of list.entries()) {
    if (!(n % BATCH)) yield;
    if (!sweeps(c) && (sharing !== undefined && !inShare(c.slot, sharing) || selection && !chosen.has(c.slot))) continue;
    const i = c.slot;
    const x0 = c.at[0] - c.moved[0], y0 = c.at[1] - c.moved[1], plane = dust.plane(x0, y0), old: V3 = [x0, y0, c.at[2] - c.moved[2] - plane];
    if (i >= DENSE && (c.msun < 300 || c.ageMyr > 12)) continue;
    const born = i < DENSE ? birthplace(gas, dust, c.slot, c.generation, c.r, c.phi, BIRTH_HEIGHT) : clump(dust, seed,
      65536 * (c.generation & 4095) + c.slot, old, pc, [{ n: 6, scatter: 40, width: 16, height: 10 }]).map(
        (v, a) => a === 2 ? v + plane : v) as V3;
    c.at = [born[0] + c.moved[0], born[1] + c.moved[1], born[2] + c.moved[2]];
    c.zPc = (born[2] - evalYoungMidplaneZ(ctx, c.r / k, c.phi)) / pc;
  }
  yield;
  sweep(list, pc);
  yield;
  if (sharing !== undefined && sharing !== 'regions') return { list: list.filter(c => inShare(c.slot, sharing)), slots };
  if (selection) return { list: list.filter(c => chosen.has(c.slot)), slots };
  if (only < SWEEPERS) list.length = Math.min(list.length, only);
  return { list, slots };
}

// source: chain.ts, the longest lived ionising star born at the end of the maximum cloud spread.
const oldestRegionMyr = L.starLife(L.HEAVY_MIN) + L.spreadMyr(Infinity);
const SWEEPERS = 400, SWEEP_MASS = 3000;
const sweeps = (p: Complex) => p.slot < SWEEPERS && p.msun > SWEEP_MASS && p.ageMyr > 3 && p.ageMyr < 50;
function sweep(list: Complex[], pc: number) {
  const free = (age: number) => age * smoothstep01(3, L.CLOUD_ALL, age), old = list.slice(0, SWEEPERS).filter(sweeps);
  const holes = old.map(p => ({ p, at: [...p.at] as V3, own: free(p.ageMyr), far: 600 * pc + det.hypot(p.moved[0], p.moved[1]) })).sort((a, b) => b.p.ageMyr - a.p.ageMyr);
  for (const c of list) {
    if (c.ageMyr > 40) continue;
    let x = c.at[0] - c.moved[0], y = c.at[1] - c.moved[1]; const x0 = x, y0 = y;
    for (const { p, at, own, far } of holes) {
      const then = p.ageMyr - c.ageMyr;
      if (then < 3) break;
      if (Math.abs(x - at[0]) > far || Math.abs(y - at[1]) > far || p === c) continue;
      const k = free(then) / Math.max(1e-6, own), px = at[0] - p.moved[0] * (1 - k), py = at[1] - p.moved[1] * (1 - k), dx = x - px, dy = y - py, d = det.hypot(dx, dy);
      if (d > 600 * pc || !(d > 0)) continue;
      const real = smoothstep01(3, 6, then) * smoothstep01(SWEEP_MASS, 2 * SWEEP_MASS, p.msun) * (1 - smoothstep01(40, 50, p.ageMyr)),
        R = Math.min(600, L.bubbleRadius(p.msun, then, p.discN)) * real * pc;
      if (d < R) { const f = (0.85 * R + 0.15 * d) / d; x = px + dx * f; y = py + dy * f; }
    }
    if (x === x0 && y === y0) continue;
    c.at = [c.at[0] + x - x0, c.at[1] + y - y0, c.at[2]]; c.r = det.hypot(x, y) / (1000 * pc); c.phi = det.atan2(y, x);
  }
}

interface Cluster extends Member { q: number; radius: number }

export const censusSfr = (gas: AnalyticDiscGas, activity: number) => absorbedRate(gas, activity) / ABSORBED_PER_SFR;

const drawn = new WeakMap<AnalyticDiscGas, { key: string; census: Census }>();
const firsts = new WeakMap<AnalyticDiscGas, { key: string; list: Complex[] }>();
export function firstComplexes(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number, n: number): Complex[] {
  const key = JSON.stringify([activity, ctx.params, sceneDust(ctx)]), whole = drawn.get(gas), known = firsts.get(gas);
  if (whole?.key === key) return whole.census.complexes;
  if (known?.key === key && known.list.length >= n) return known.list;
  const { list } = atOnce(complexSteps(ctx, gas, censusSfr(gas, activity), n));
  firsts.set(gas, { key, list });
  return list;
}
export function galaxyCensus(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number): Census {
  const p = ctx.params, key = JSON.stringify([activity, p, sceneDust(ctx)]), known = drawn.get(gas);
  if (known?.key === key) return known.census;
  const census = drawCensus(ctx, gas, activity);
  drawn.set(gas, { key, census });
  return census;
}

export function drawCensus(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number): Census;
export function drawCensus(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number, wanted: Wanted): Pick<Census, 'complexes' | 'regions' | 'scale'>;
export function drawCensus(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number, wanted?: Wanted) {
  return atOnce(censusSteps(ctx, gas, activity, wanted));
}
export const censusSteps = (ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number, wanted?: Wanted) =>
  dearSteps('young nebulae', JSON.stringify([gas.frame.params.seed, ctx.params.stellarTimeMyr ?? 0, isSelection(wanted) ? 'one place' : wanted ?? 'all']), drawSteps(ctx, gas, activity, wanted));
function* drawSteps(ctx: GalaxyStructureContext, gas: AnalyticDiscGas, activity: number, wanted?: Wanted): Generator<void, Census> {
  const sfr = gas.tables?.mH2 ? censusSfr(gas, activity) : 0, seed = gas.frame.params.seed >>> 0, pc = 1 / (1000 * gas.kpcPerUnit);
  const { list, slots } = yield* complexSteps(ctx, gas, sfr, typeof wanted === 'number' ? wanted + 1 : Infinity, wanted), budget = stellarBudget(ctx.params);
  const out: Census = { complexes: list, regions: [], blasts: [], clouds: [], holes: [], wolfRayet: [],
    sfr, q: 0, qOf: new Array<number>(list.length).fill(0), scale: 1, leaked: 0, faintQ: 0, faintCount: 0,
    ccRate: 0, iaRate: L.iaPerCentury(budget.stellarMass, budget.bulgeFraction, sfr), slots, stars: 0 };
  const selected = isSelection(wanted) ? wanted : undefined;
  let leaked = 0;
  for (const [index, c] of list.entries()) {
    if (!(index % BATCH)) yield;
    const young = hasYoungStars(c.ageMyr, L.spreadMyr(c.cloudPc));
    if (c.msun < L.COMPLEX_MIN || !young && !beforeBirth(c.ageMyr)) continue;
    const cloud = (!selected || selected.cloud?.(c)) && hasBirthCloud(c.ageMyr) ? { complex: index, msun: c.cloudMsun, radiusPc: c.cloudPc, active: false, reflects: false } : null;
    if (cloud) out.clouds.push(cloud);
    if (!young) continue;
    const here: Cluster[] = [];
    let dying = 0;
    const births = !selected || cloud || selected.wind || selected.blast ? clusterBirths(seed, c) : [];
    for (const { k, massMsun: m, ageMyr: age } of births) {
      const [a, b, g] = four(seed, c.slot, 17 + 8 * (c.generation & 1023) + 8192 * (k + 1));
      const far = k ? c.cloudPc * a * pc : 0, z = 2 * b - 1, across = far * Math.sqrt(1 - z * z);
      const at: V3 = [c.at[0] + across * det.cos(2 * Math.PI * g), c.at[1] + ctx.hand * across * det.sin(2 * Math.PI * g), c.at[2] + 0.6 * far * z];
      let q = 0, star = 0, primaryRank = -1;
      eachHeavyStar(seed, c, k, m, (M, j) => {
        const life = L.starLife(M);
        out.stars++;
        if (age < life) {
          if (!selected || cloud) q += L.starQ(M) * L.starFade(age / life);
          if (M > star) { star = M; primaryRank = j; }
          if (!selected || selected.wind?.(c, M)) {
            const sinceMyr = windAge(M, c.logZ, age, life);
            if (sinceMyr !== undefined) out.wolfRayet.push({ complex: index, at, msun: M, sinceMyr });
          }
        }
        else {
          if (age - life < 5) dying++;
          const ageKyr = blastAge(age, life);
          if (ageKyr !== undefined && (!selected || selected.blast?.(c, M))) {
            const [d, e, f2, i] = four(seed ^ 0x3b1a, c.slot, 131072 * k + j), go = (i < 0.1 ? 25 : 4.5) * life * pc;
            const [p2, r2] = four(seed ^ 0x3b1b, c.slot, 131072 * k + j);
            out.blasts.push({ complex: index, ageKyr, msun: M, at: [at[0] + gauss(d, e) * go, at[1] + ctx.hand * gauss(f2, p2) * go, at[2] + 0.5 * gauss(p2, r2) * go] });
          }
        }
      });
      if (q > 0) here.push({ k, msun: m, ageMyr: age, at, q, star, rank: primaryRank, radius: L.regionRadius(q, age, c.cloudPc, c.cloudN, c.discN) });
    }
    out.ccRate += dying / 5e4;
    const total = here.reduce((s, x) => s + x.q, 0);
    out.q += out.qOf[index] = total;
    if (cloud) { cloud.active = here.length > 0 || c.ageMyr > 0; cloud.reflects = total > 0 && total < 1e47; }
    if ((!selected || selected.hole?.(c)) && c.ageMyr > 3 && L.HEAVY_PER_MSUN * c.msun * Math.min(1, c.ageMyr / 40) > 3) {
      const r = L.bubbleRadius(c.msun, c.ageMyr, c.discN);
      if (r > 30) out.holes.push({ complex: index, radiusPc: r });
    }
    if (selected) continue;
    here.sort((a, b) => b.q - a.q);
    let found: Region[] = here.map(
      x => ({
        complex: index, at: x.at, radiusPc: x.radius, q: x.q, held: 0, ageMyr: x.ageMyr, msun: x.msun,
        clusters: 1, star: x.star, n: 0, members: [{ k: x.k, star: x.star, rank: x.rank, msun: x.msun, ageMyr: x.ageMyr, at: x.at }]
      })
    );
    for (let joined = found.length > 1, pass = 0; joined && pass < 6; pass++) {
      joined = false;
      const kept: Region[] = [];
      for (const x of found) {
        const reach = x.q < Q_LIMIT ? Math.min(HOSTS, kept.length) : kept.length;
        let host: Region | undefined;
        for (let i = 0; i < reach && !host; i++) { const r = kept[i]!; if (det.hypot(r.at[0] - x.at[0], r.at[1] - x.at[1], r.at[2] - x.at[2]) / pc < r.radiusPc + x.radiusPc) host = r; }
        if (!host) { kept.push(x); continue; }
        joined = true;
        host.members.push(...x.members); host.q += x.q; host.msun += x.msun; host.clusters += x.clusters; host.star = Math.max(host.star, x.star);
        host.radiusPc = Math.max(det.cbrt(det.whole(host.radiusPc, 3) + det.whole(x.radiusPc, 3)), L.regionRadius(host.q, host.ageMyr, c.cloudPc, c.cloudN, c.discN));
      }
      found = kept;
    }
    for (const r of found) {
      r.held = r.q * L.heldShare(r.radiusPc, c.cloudPc); r.n = L.ionisedN(r.held, r.radiusPc);
      leaked += r.q - r.held;
      if (r.q >= Q_LIMIT) out.regions.push(r); else { out.faintQ += r.q; out.faintCount++; }
    }
  }
  out.regions.sort((a, b) => b.held - a.held);
  out.scale = out.q > 0 ? absorbedRate(gas, activity) / out.q : 0;
  out.leaked = out.q > 0 ? leaked / out.q : 0;
  return out;
}
