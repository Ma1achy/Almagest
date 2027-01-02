import { erf } from '../../../../../core/math/integration/erf.twin';
import * as det from '../../../../../core/math/det';
import { bellDraw, byName, childOf, draw } from '../../../../../core/random/chain';
import { child } from '../../../../../universe/census/chance';
import { growthSpeed, haloPath, LAW, lawPath } from '../../../../../universe/census/galaxy';
import { cosmologyOfCauses } from '../../../../../universe/census/ladder';
import { companion, companions } from '../../../../../universe/census/population';
import { LEAST } from '../../../../../universe/catalogue/hosts';
import { momentAt, orbit } from '../../../../../universe/catalogue/members';
import { axesOf } from '../../../../../universe/sky/index';
import { axisOf, turnOf } from '../../../../../universe/time/light';
import { MYR_PER_KPC_PER_KMS } from '../../../../../core/physics/dynamics/units';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { YEAR_S, seconds, type Moment } from '../../../../../universe/time/clock';
import { memberRandom } from '../../physics/nebular/recruits';
import type { Member, Complex } from '../../physics/nebular/census';
import { families } from '../../physics/nebular/families';
import { inKiloparsecs } from '../../physics/reading';
import { boundClusterShare, dyingMass } from '../../physics/nebular/chain';
import { circularSpeedAtKpc, type GalaxyLaws } from '../face';
import { censusAt } from '../nebulae';
import { complexAddress } from '../nebula-address';
import { placeOfCensus } from '../birth-place';
import type { GalaxyLawsError, GalaxyStructureChild, StructureChildKind, StructureStarMember, Vec3Kpc } from '../types';

const MYR_S = 1e6 * YEAR_S;
type V3 = [number, number, number];

function toward(u: number, v: number): V3 {
  const z = 2 * u - 1, f = 2 * Math.PI * v, r = Math.sqrt(1 - z * z);
  return [r * det.cos(f), r * det.sin(f), z];
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = det.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function plane(n: V3): [V3, V3] {
  const a = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n));
  return [a, cross(n, a)];
}

function onCircle(laws: GalaxyLaws, seed: number, rKpc: number, myr: number, back = 0): Vec3Kpc {
  const [a, b] = plane(toward(draw(seed, 'orbit.pole'), draw(seed, 'orbit.node')));
  const f = 2 * Math.PI * draw(seed, 'orbit.phase') + (circularSpeedAtKpc(laws, rKpc) / rKpc) * (myr / MYR_PER_KPC_PER_KMS) - back;
  return [0, 1, 2].map(k => rKpc * (det.cos(f) * a[k]! + det.sin(f) * b[k]!)) as V3;
}

// source: Harris, Blakeslee & Harris 2017 ApJ 836 67: the mass in globular clusters is 2.9e-5 of the halo's
const GLOBULARS_OVER_HALO = 2.9e-5;
// source: Brodie & Strader 2006 ARA&A 44 193: a lognormal of mass with its turnover near 2e5 Msun, spread 0.5 dex
const GLOBULAR_DEX = 0.5, GLOBULAR_LOG_MASS = 5.2, GLOBULAR_SIGMA_MAX = 2.8;
const GLOBULAR_MEAN = det.pow10(GLOBULAR_LOG_MASS) * det.exp(det.whole((GLOBULAR_DEX * Math.LN10), 2) / 2);
const GLOBULAR_TOP = det.pow10(GLOBULAR_LOG_MASS + GLOBULAR_DEX * GLOBULAR_SIGMA_MAX);
// source: Fall & Zhang 2001 ApJ 561 751: clusters below 1e4 Msun evaporate over a Hubble time
const GLOBULAR_MIN = 1e4;
const GLOBULAR_Z_MIN = (det.log10(GLOBULAR_MIN) - GLOBULAR_LOG_MASS) / GLOBULAR_DEX;
// source: Kruijssen 2015 MNRAS 454 1658: surviving share of bound clusters formed over an early 2 Gyr epoch
const GLOBULAR_SURVIVAL = 0.15, GLOBULAR_EPOCH_GYR = 2;

function truncatedNormal(u: number, lo: number, hi: number): number {
  if (hi <= lo) return lo;
  const a = erf(lo * Math.SQRT1_2), target = a + u * (erf(hi * Math.SQRT1_2) - a);
  let low = lo, high = hi;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (low + high);
    if (erf(mid * Math.SQRT1_2) < target) low = mid; else high = mid;
  }
  return 0.5 * (low + high);
}

function globulars(laws: GalaxyLaws, myr: number): GalaxyStructureChild[] {
  const { causes, shape, address, seed } = laws.record;
  const epochGyr = Math.min(GLOBULAR_EPOCH_GYR, Math.max(0.2, causes.cosmicTimeGyr));
  const radiusKpc = Math.max(0.05, causes.bulgeShare > 0.7 ? shape.bulgeRadiusKpc : shape.discScaleKpc);
  const pastSfr = causes.stellarMassMsun / ((1 - LAW.returned) * epochGyr * 1e9);
  const sigmaSfr = pastSfr / (2 * Math.PI * radiusKpc * radiusKpc);
  const boundMass = boundClusterShare(sigmaSfr) * GLOBULAR_SURVIVAL * causes.stellarMassMsun;
  const systemMass = Math.min(GLOBULARS_OVER_HALO * causes.haloMassMsun, boundMass);
  const gcSeed = byName(seed, 'place', 'globular');
  const masses: number[] = [];
  if (systemMass >= 4 * GLOBULAR_TOP) {
    const count = Math.round(systemMass / GLOBULAR_MEAN);
    for (let i = 0; i < count; i++) {
      const s = childOf(gcSeed, 'part', i);
      masses.push(det.pow10(GLOBULAR_LOG_MASS + GLOBULAR_DEX * Math.max(-GLOBULAR_SIGMA_MAX, Math.min(GLOBULAR_SIGMA_MAX, bellDraw(s, 'structure.mass')))));
    }
  } else {
    let left = systemMass;
    for (let i = 0; left >= GLOBULAR_MIN; i++) {
      const s = childOf(gcSeed, 'part', i);
      const zHi = Math.min(GLOBULAR_SIGMA_MAX, (det.log10(left) - GLOBULAR_LOG_MASS) / GLOBULAR_DEX);
      const mass = Math.min(left, Math.max(GLOBULAR_MIN, det.pow10(GLOBULAR_LOG_MASS + GLOBULAR_DEX * truncatedNormal(draw(s, 'structure.mass'), GLOBULAR_Z_MIN, zHi))));
      masses.push(mass);
      left -= mass;
    }
  }
  return masses.map((mass, i) => {
    const s = childOf(gcSeed, 'part', i);
    // source: Harris 1996 AJ 112 1487 (2010 edition): half of the Milky Way's lie within some 5 kpc, number density near r^-3.5 outside a core; the scaling with the disc is assumed
    const u = Math.max(1e-6, draw(s, 'structure.radius')), core = 1.2 * shape.discScaleKpc / 2.6;
    const r = Math.min(30 * core, Math.max(0.3 * core, core * Math.sqrt(det.pow(u, -0.9) - 1) * 2.2 + 0.2));
    // source: Brodie & Strader 2006: two families, about [Fe/H] -1.5 (most) and -0.5
    const poor = draw(s, 'structure.family') < 0.7;
    const age = Math.min(causes.cosmicTimeGyr - 0.4, (poor ? 12.5 : 11.5) + 0.4 * bellDraw(s, 'structure.age'));
    const halfLightPc = 3 * det.pow10((0.2 * bellDraw(s, 'structure.size')));
    return {
      address: `${address}/globular/${i}`, kind: 'globular-cluster', seed: s, centreKpc: onCircle(laws, s, r, myr),
      // source: King 1962 AJ 67 471: the tidal edge at some ten half-light radii
      radiusKpc: (10 * halfLightPc) / 1000, halfLightPc, stellarMassMsun: mass,
      // source: McLaughlin 2000 ApJ 539 618: old clusters have some 1.9 Msun for each Lsun
      lightLsunR: mass / 1.9, ageGyr: age, ironDex: (poor ? -1.5 : -0.5) + 0.25 * bellDraw(s, 'structure.iron'), alphaDex: 0.3,
    };
  });
}

// source: a record with no catalogue galaxy behind it is given a census name of its own from its seed
const RECORD_NAME = 1;
const MOST_SATELLITES = 200;

function censusHost(laws: GalaxyLaws, myr: number) {
  const { causes, seed } = laws.record, g = laws.formation?.galaxy;
  const name = g?.name ?? child({ hi: 0, lo: seed >>> 0 }, RECORD_NAME);
  const path = g?.line ? lawPath(g.line.at, g.line.speed, g.causes) : haloPath(g?.halo ?? causes.haloMassMsun, g?.z ?? causes.redshiftZ, growthSpeed(name), g?.causes);
  return { name, path, tGyr: (g?.t ?? causes.cosmicTimeGyr) + myr / 1000, untilGyr: g?.satellite ? g.infall : Infinity };
}

function satellites(laws: GalaxyLaws, myr: number): GalaxyStructureChild[] {
  const { address, seed } = laws.record, host = censusHost(laws, myr);
  if (!(host.tGyr > 0)) return [];
  const law = cosmologyOfCauses(host.path.causes), moment = momentAt(law.redshiftAtAgeGyr(host.tGyr), law);
  const [x, y, z] = axesOf(axisOf(host.name), turnOf(host.name));
  const found = companions(host.name, host.path, host.tGyr, LEAST[2], 1, host.untilGyr).sort((a, b) => b.halo - a.halo || a.slot - b.slot).slice(0, MOST_SATELLITES);
  return found.map(a => {
    const g = companion(a, host.path, host.tGyr), at = orbit(a, host.path, moment, law);
    const kpc = (axis: V3) => (at[0] * axis[0] + at[1] * axis[1] + at[2] * axis[2]) * 1000 * moment.a;
    return {
      address: `${address}/satellite/${a.slot}`, kind: 'satellite', seed: childOf(byName(seed, 'place', 'satellite'), 'part', a.slot),
      centreKpc: [kpc(x), kpc(y), kpc(z)], radiusKpc: 4 * g.radius, halfLightPc: 1000 * g.radius, stellarMassMsun: g.stars,
      lightLsunR: g.light.r, ageGyr: g.age, ironDex: g.metals, alphaDex: 0.2,
    };
  });
}

function streams(laws: GalaxyLaws, myr: number): GalaxyStructureChild[] {
  const { causes, address, seed } = laws.record, met = causes.lastMeeting;
  if (!met || met.massRatio > 0.2 || met.massRatio <= 0) return [];
  const sinceMyr = -met.timeOffsetGyr * 1000 + myr;
  if (sinceMyr <= 0 || sinceMyr > 6000) return [];
  const s = byName(seed, 'place', 'stream'), r = laws.record.shape.discScaleKpc * (5 + 8 * draw(s, 'structure.radius'));
  // source: Johnston 1998 ApJ 495 297: debris spreads in orbital energy by (m / M)^(1/3), so its arc grows as that times the angle gone round
  const gone = (circularSpeedAtKpc(laws, r) / r) * (sinceMyr / MYR_PER_KPC_PER_KMS);
  const arc = Math.min(2 * Math.PI, gone * det.cbrt(met.massRatio));
  const mass = causes.stellarMassMsun * met.massRatio * 0.5, width = r * det.cbrt(met.massRatio) * 0.3;
  return [{
    address: `${address}/stream/0`, kind: 'stream', seed: s, centreKpc: onCircle(laws, s, r, myr), radiusKpc: width, halfLightPc: width * 1000,
    stellarMassMsun: mass, lightLsunR: mass / 2, ageGyr: Math.min(causes.cosmicTimeGyr - 1, 8), ironDex: -1 + 0.3 * det.log10(mass / 1e8), alphaDex: 0.2,
    spineKpc: Array.from({ length: 24 }, (_, i) => onCircle(laws, s, r, myr, arc * (i / 23 - 0.5))),
  }];
}

function shells(laws: GalaxyLaws, myr: number): GalaxyStructureChild[] {
  const { causes, address, seed, shape } = laws.record, met = causes.lastMeeting;
  if (!met || causes.bulgeShare < 0.7 || met.radiality < 0.7 || met.massRatio > 0.4 || met.massRatio <= 0.02) return [];
  const sinceMyr = -met.timeOffsetGyr * 1000 + myr;
  if (sinceMyr <= 0 || sinceMyr > 4000) return [];
  const s = byName(seed, 'place', 'shell'), axis = toward(draw(s, 'axis.u'), draw(s, 'axis.v'));
  const out: GalaxyStructureChild[] = [];
  const inner = 0.5 * shape.bulgeRadiusKpc, outer = 12 * shape.bulgeRadiusKpc;
  const speed = circularSpeedAtKpc(laws, 3 * shape.bulgeRadiusKpc);
  const mass = causes.stellarMassMsun * met.massRatio * 0.3;
  // source: Quinn 1984 ApJ 279 596, phase wrapping in a flat rotation curve. Alternate sides at r = v t / (n sqrt(2 pi)) after n half periods.
  for (let n = 1; n <= 60 && out.length < 12; n++) {
    const r = (speed * sinceMyr) / MYR_PER_KPC_PER_KMS / (n * Math.sqrt(2 * Math.PI));
    if (r > outer) continue;
    if (r < inner) break;
    const side = n % 2 === 0 ? 1 : -1;
    out.push({
      address: `${address}/shell/${n}`, kind: 'shell', seed: childOf(s, 'part', n), centreKpc: [0, 0, 0], radiusKpc: r, halfLightPc: r * 1000,
      stellarMassMsun: mass / 12, lightLsunR: mass / 24, ageGyr: Math.min(causes.cosmicTimeGyr - 1, 8), ironDex: -0.6, alphaDex: 0.2,
      plungeAxis: [side * axis[0], side * axis[1], side * axis[2]],
    });
  }
  return out;
}

function metYoungClusters(laws: GalaxyLaws, moment: Moment): Result<GalaxyStructureChild[], GalaxyLawsError> {
  const out: GalaxyStructureChild[] = [], galaxy = laws.record.address;
  for (const family of families(laws, moment)) {
    const own = youngClusters(family.laws, family.moment);
    if (!own.ok) return own;
    for (const x of own.value) out.push({
      ...x, address: `${galaxy}/part/${family.part}${x.address.slice(galaxy.length)}`,
      centreKpc: inKiloparsecs(family.atPc(family.frontKpc(x.centreKpc), 'gas', x.seed)),
    });
  }
  return succeeded(out);
}

export function youngCluster(laws: GalaxyLaws, moment: Moment, x: Complex, m: Member): GalaxyStructureChild {
  return {
    address: `${complexAddress(laws.record.address, x)}/cluster/${m.k}`, kind: 'young-cluster',
    seed: Math.floor(memberRandom(laws.record.seed, x, m.k, 0)[0] * 4294967296) >>> 0,
    centreKpc: placeOfCensus(laws, m.at, moment),
    // source: Portegies Zwart, McMillan & Gieles 2010 ARA&A 48 431: young clusters have half-light radii of about 1 pc
    radiusKpc: 0.01, halfLightPc: 1, stellarMassMsun: m.msun,
    // source: Bruzual & Charlot 2003 MNRAS 344 1000: a population under 10 Myr gives some 20 Lsun for each Msun
    lightLsunR: 20 * m.msun, ageGyr: m.ageMyr / 1000, ironDex: x.logZ, alphaDex: 0,
  };
}

function youngClusters(laws: GalaxyLaws, moment: Moment): Result<GalaxyStructureChild[], GalaxyLawsError> {
  if (laws.meeting) return metYoungClusters(laws, moment);
  const census = censusAt(laws, moment);
  if (!census.ok) return census;
  const c = census.value, out: GalaxyStructureChild[] = [];
  if (c) for (const region of c.regions) {
    const x = c.complexes[region.complex]!;
    for (const m of region.members) out.push(youngCluster(laws, moment, x, m));
  }
  return succeeded(out);
}

export function structuresAt(laws: GalaxyLaws, moment: Moment, kinds: readonly StructureChildKind[]): Result<readonly GalaxyStructureChild[], GalaxyLawsError> {
  const myr = seconds(moment - laws.record.referenceMoment) / MYR_S, out: GalaxyStructureChild[] = [];
  for (const kind of new Set(kinds)) {
    if (kind === 'globular-cluster') out.push(...globulars(laws, myr));
    else if (kind === 'satellite') out.push(...satellites(laws, myr));
    else if (kind === 'stream') out.push(...streams(laws, myr));
    else if (kind === 'shell') out.push(...shells(laws, myr));
    else {
      const young = youngClusters(laws, moment);
      if (!young.ok) return young;
      for (const x of young.value) out.push(x);
    }
  }
  return succeeded(out);
}

// source: Kroupa 2001 MNRAS 322 231: dN/dm as m^-1.3 from 0.08 to 0.5 Msun and m^-2.3 above
const LOW = 0.08, BEND = 0.5;
const LOW_AREA = (det.pow(LOW, -0.3) - det.pow(BEND, -0.3)) / 0.3;
const highArea = (top: number) => 0.5 * (det.pow(BEND, -1.3) - det.pow(top, -1.3)) / 1.3;
const massIntegral = (top: number) => (det.pow(BEND, 0.7) - det.pow(LOW, 0.7)) / 0.7 + 0.5 * (det.pow(BEND, -0.3) - det.pow(top, -0.3)) / 0.3;
const lightIntegral = (top: number) => (det.pow(BEND, 3.7) - det.pow(LOW, 3.7)) / 3.7 + 0.5 * (det.pow(top, 2.7) - det.pow(BEND, 2.7)) / 2.7;

export function heaviestLivingMsun(ageGyr: number): number {
  // source: main-sequence lifetime near 10 Gyr (m / Msun)^-2.5 below 8 Msun; above, the models of physics/nebular/chain.ts
  return ageGyr * 1000 > 40 ? Math.min(8, det.pow((10 / ageGyr), 0.4)) : dyingMass(Math.max(0.5, ageGyr * 1000));
}
const topOf = (child: GalaxyStructureChild) => Math.max(BEND * 1.01, heaviestLivingMsun(child.ageGyr));

export function memberCount(child: GalaxyStructureChild): number {
  const top = topOf(child);
  return Math.max(1, Math.round(child.stellarMassMsun * (LOW_AREA + highArea(top)) / massIntegral(top)));
}

export function memberStar(child: GalaxyStructureChild, index: number): Result<StructureStarMember, GalaxyLawsError> {
  const count = memberCount(child), address = `${child.address}/star/${index}`;
  if (!Number.isInteger(index) || index < 0 || index >= count) return failed({ kind: 'not-found', address, reason: `it has ${count} stars` });
  const s = childOf(child.seed, 'individual', index), top = topOf(child);
  const u = draw(s, 'structure.mass') * (LOW_AREA + highArea(top));
  const mass = u < LOW_AREA ? det.pow((det.pow(LOW, -0.3) - 0.3 * u), (-1 / 0.3)) : det.pow((det.pow(BEND, -1.3) - (1.3 * (u - LOW_AREA)) / 0.5), (-1 / 1.3));
  const light = child.lightLsunR * (det.whole(mass, 4) * (LOW_AREA + highArea(top))) / (lightIntegral(top) * count);
  return succeeded({
    address, parentAddress: child.address, starPlace: [0, 0, 0, 0, index], seed: s, positionKpc: memberPlace(child, s), massMsun: mass, lightLsunR: light,
    ageGyr: child.ageGyr, ironDex: child.ironDex, alphaDex: child.alphaDex,
  });
}

function memberPlace(child: GalaxyStructureChild, s: number): Vec3Kpc {
  const c = child.centreKpc, way = toward(draw(s, 'way.u'), draw(s, 'way.v'));
  if (child.spineKpc) {
    const t = draw(s, 'structure.along') * (child.spineKpc.length - 1), i = Math.floor(t), f = t - i, a = child.spineKpc[i]!, b = child.spineKpc[Math.min(i + 1, child.spineKpc.length - 1)]!;
    const width = child.radiusKpc * Math.abs(bellDraw(s, 'structure.across'));
    return [0, 1, 2].map(k => a[k]! + (b[k]! - a[k]!) * f + width * way[k]!) as V3;
  }
  if (child.plungeAxis) {
    const z = 1 - 0.43 * draw(s, 'structure.cap'), f = 2 * Math.PI * draw(s, 'structure.turn'), axis = child.plungeAxis as V3, [a, b] = plane(axis), q = Math.sqrt(1 - z * z);
    const r = child.radiusKpc * (1 - 0.08 * Math.abs(bellDraw(s, 'structure.thick')));
    return [0, 1, 2].map(k => c[k]! + r * (z * axis[k]! + q * (det.cos(f) * a[k]! + det.sin(f) * b[k]!))) as V3;
  }
  // source: Plummer 1911 MNRAS 71 460: half the light within 1.305 scale radii
  const a = child.halfLightPc / 1.305 / 1000, u = Math.max(1e-9, draw(s, 'structure.radius'));
  const r = Math.min(child.radiusKpc, a / Math.sqrt(Math.max(1e-9, det.pow(u, (-2 / 3)) - 1)));
  return [0, 1, 2].map(k => c[k]! + r * way[k]!) as V3;
}
