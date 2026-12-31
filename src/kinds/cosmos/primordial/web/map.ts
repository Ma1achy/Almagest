import { requireCatalogueWork } from '../../../../universe/catalogue/access';
import { BoundedMap } from '../../../../core/memory/cache';
import { boltzmannJK, lightSpeedUmS, megaparsecCm, protonKg, solarLuminosityErgS } from '../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../core/result';
import { noteFault } from '../../../../core/workers/spawn';
// source: cloud/early-universe web_view.py (Region, matter)
import { catalogueKey } from '../../../../universe/catalogue/key';
import { keyOf, openCatalogue, placeOf, type Sky } from '../../../../universe/catalogue/index';
import type { CatalogueCauses } from '../../../../universe/catalogue/cosmology';
import { defaultCosmology } from '../../../../core/physics/cosmology';
import { clear } from '../../../../universe/kernels';
import { pack, region, sample } from '../../../../universe/address/field';
import { D2_NOW, pathFor, type HostTile } from '../../../../universe/catalogue/hosts';
import { TILE, type Vec3 } from '../../../../universe/interface';
import type { CellFault } from '../../../../universe/rows';
import { BLOCK, LEVEL, MARGIN, POINTS, SIDE } from '../view-blocks';
import { between, readEntries, spectrumAt } from '../../../../universe/sky/index';
import { filmRgb } from '../film';

const cosmos = defaultCosmology();

export const LEAST_HALO = 3e11;
// source: Arnaud et al. (2010) A&A 517, A92, Thomson cross section cm^2 * Mpc/cm / m_e c^2 (keV).
const THOMSON_MPC_PER_ME_C2 = 6.6524587e-25 * megaparsecCm / 510.99895;
const THOMSON_MPC_CM3 = 6.6524587e-25 * megaparsecCm;

// source: cosmology.py (r200, t_virial); cMpc, MK
export const edgeOf = (M: number, law = cosmos): number => law.r200MeanMpc(M);
export function heatOf(M: number, z: number, law = cosmos): number { const r = edgeOf(M, law) / (1 + z), v2 = 4.30091e-9 * M / r * 1e6; return .59 * protonKg * v2 / (2 * boltzmannJK) / 1e6; }

// source: Arnaud et al. (2010) eqs. 5 & 13: universal pressure profile P_500 (keV cm^-3) and dimensionless gNFW shape.
export function clusterPressureProfile(massSolar: number, z: number, law = cosmos): { readonly r500Mpc: number; readonly p500KevCm3: number; readonly temperatureKev: number } {
  const m500 = 0.65 * massSolar;
  const crit = law.criticalDensitySolarPerMpc3(z);
  const r500Mpc = Math.cbrt(3 * m500 / (4 * Math.PI * 500 * crit));
  const h70 = law.numbers.hubbleOver100 / 0.7;
  const p500KevCm3 = 1.65e-3 * law.expansion(z) ** (8 / 3) * (m500 / (3e14 / h70)) ** (2 / 3 + 0.12) * h70 * h70;
  const temperatureKev = 9.5 * (r500Mpc / 1.2) ** 2;
  return { r500Mpc, p500KevCm3, temperatureKev };
}

// source: Arnaud et al. (2010) eq. 12: gNFW universal pressure shape p(x).
export function universalPressure(x: number): number {
  const scaled = 1.177 * Math.max(x, 0.04);
  return 8.403 / (scaled ** 0.3081 * (1 + scaled ** 1.0510) ** ((5.4905 - 0.3081) / 1.0510));
}

export function clusterComptonY(massSolar: number, z: number, impactMpc: number, law = cosmos): { readonly y: number; readonly tau: number; readonly xray: number } {
  const { r500Mpc, p500KevCm3, temperatureKev } = clusterPressureProfile(massSolar, z, law);
  const b = impactMpc / Math.max(r500Mpc, 1e-6);
  if (b >= 5) return { y: 0, tau: 0, xray: 0 };
  const halfZ = Math.sqrt(Math.max(0, 25 - b * b));
  const steps = 24;
  const dz = (2 * halfZ * r500Mpc) / steps;
  let intP = 0;
  let intNe = 0;
  let intEm = 0;
  for (let i = 0; i < steps; i++) {
    const zPos = (-halfZ + (i + 0.5) * (2 * halfZ / steps));
    const r = Math.hypot(b, zPos);
    const pressure = p500KevCm3 * universalPressure(r);
    const kt = Math.max(0.1, temperatureKev * 1.35 * (r / 0.045 + 0.45) / (r / 0.045 + 1) / (1 + (r / 0.6) ** 2) ** 0.45);
    const ne = pressure / kt;
    intP += pressure * dz;
    intNe += ne * dz;
    intEm += ne * ne * Math.sqrt(kt) * dz;
  }
  return { y: intP * THOMSON_MPC_PER_ME_C2, tau: intNe * THOMSON_MPC_CM3, xray: intEm };
}

export interface ClusterHalo {
  readonly address: string;
  readonly firstMpc: Vec3;
  readonly nowMpc: Vec3;
  readonly lagrangianMpc: number;
  readonly r200Mpc: number;
  readonly massSolar: number;
  readonly temperatureMk: number;
  readonly velocityKmS: Vec3;
}

export interface BlockAsk { seed: number; z: number; cell: Vec3 }
export interface BlockMade {
  moved: Int16Array<ArrayBuffer>;
  span: Float32Array<ArrayBuffer>;
  halos: Float32Array<ArrayBuffer>;
}

const CATALOGUE_CACHE = new BoundedMap<string, { seed: number; sky: Sky }>(4);
export const held = (seed: number, causes?: CatalogueCauses) => CATALOGUE_CACHE.getOrMake(catalogueKey(seed, causes),
  () => ({ seed, sky: openCatalogue({ seed, causes, fieldRoom: 70e6, hostRoom: 12e6 }) }));
type ClusterCatalogue = Pick<Sky, 'hosts'> & Partial<Pick<Sky, 'law'>>;

export function halosInChecked(sky: ClusterCatalogue, cornerMpc: Vec3, wideMpc: number, z: number): Result<ClusterHalo[], CellFault> {
  for (const work = halosInSteps(sky, cornerMpc, wideMpc, z);;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

export function* halosInSteps(sky: ClusterCatalogue, cornerMpc: Vec3, wideMpc: number, z: number, causes?: CatalogueCauses):
  Generator<void, Result<ClusterHalo[], CellFault>> {
  requireCatalogueWork();
  const law = sky.law ?? cosmos;
  const D = law.growth(z), D2 = law.growth2(z), out: ClusterHalo[] = [];
  const secondGrowthToday = law === cosmos ? D2_NOW : law.growth2(0);
  const kVel = (1 / (1 + z)) * law.hubbleKmSPerMpc * law.expansion(z);
  const d1 = law.growthSlope(z), d2 = law.growth2Slope(z);
  for (let level = 6; level <= LEVEL; level++) {
    const size = TILE * 512 / 2 ** level, reach = 4 * 1.6 * 512 / 2 ** level, lo = cornerMpc.map(c => Math.floor((c - reach) / size)), hi = cornerMpc.map(c => Math.floor((c + wideMpc + reach) / size));
    for (let a = lo[0]!; a <= hi[0]!; a++) for (let b = lo[1]!; b <= hi[1]!; b++) for (let c = lo[2]!; c <= hi[2]!; c++) {
      yield;
      const tile = sky.hosts(level, [a, b, c]);
      if (!tile.ok) return failed(tile.error);
      const t: HostTile = tile.value;
      for (let i = 0; i < t.count; i++) {
        if (10 ** t.logM[i]! < LEAST_HALO) break;
        const M = z === 0 ? 10 ** t.logM[i]! : pathFor(t.logM[i]!, t.speed[i]!, causes).mass(z), R = law.radiusMpc(M);
        if (M < 1e10) continue;
        const first: Vec3 = [0, 0, 0], now: Vec3 = [0, 0, 0], velocityKmS: Vec3 = [0, 0, 0];
        let d2Dist = 0;
        for (let q = 0; q < 3; q++) {
          const today = t.corner[q]! + t.at[3 * i + q]! - cornerMpc[q]!, p = t.pull[3 * i + q]!, p2 = t.pull2[3 * i + q]!;
          first[q] = today - p - p2 * secondGrowthToday; now[q] = first[q]! + p * D + p2 * D2;
          velocityKmS[q] = kVel * (p * d1 + p2 * d2);
          const e = Math.max(0, -first[q]!, first[q]! - wideMpc); d2Dist += e * e;
        }
        if (d2Dist < R * R) {
          out.push({
            address: keyOf({ level: t.level, cell: [t.lattice[3 * i]!, t.lattice[3 * i + 1]!, t.lattice[3 * i + 2]!], path: [t.slot[i]!] }),
            firstMpc: first,
            nowMpc: now,
            lagrangianMpc: R,
            r200Mpc: edgeOf(M, law),
            massSolar: M,
            temperatureMk: heatOf(M, z, law),
            velocityKmS,
          });
        }
      }
    }
  }
  return succeeded(out.sort((a, b) => b.lagrangianMpc - a.lagrangianMpc));
}

export function halosIn(sky: ClusterCatalogue, cornerMpc: Vec3, wideMpc: number, z: number): number[][] {
  const checked = halosInChecked(sky, cornerMpc, wideMpc, z);
  if (!checked.ok) { noteFault(checked.error.message, String(checked.error.index)); return []; }
  return checked.value.map(h => [...h.firstMpc, h.lagrangianMpc, ...h.nowMpc, h.r200Mpc, h.temperatureMk, 0, 0, 0]);
}

export function blockOf({ seed, z, cell }: BlockAsk, sky: Sky = held(seed).sky): BlockMade {
  const D = cosmos.growth(z), D2 = cosmos.growth2(z), corner = cell.map(c => c * BLOCK) as Vec3;
  const lo = cell.map(c => c * POINTS - MARGIN) as Vec3, knot = sky.knot(9, cell.map(c => Math.floor(c * BLOCK / TILE)) as Vec3), r = region(seed, LEVEL, lo, SIDE, knot.total, false);
  const f = pack(r.total, lo, SIDE, lo, SIDE); clear();
  const n = SIDE ** 3, d = [0, 1, 2].map(() => new Float32Array(n)), span = new Float32Array(6);
  for (let a = 0; a < 3; a++) {
    const from = f.data[a + 1]!, k = f.scale[a + 1]!, to = d[a]!; let least = Infinity, most = -Infinity;
    for (let x = 0, i = 0; x < SIDE; x++) for (let y = 0; y < SIDE; y++) for (let w = 0; w < SIDE; w++, i++) {
      const v = to[i] = D * from[i]! * k + D2 * sample(knot.tide, a, (lo[0] + x) / 8, (lo[1] + y) / 8, (lo[2] + w) / 8);
      if (v < least) least = v; if (v > most) most = v;
    }
    span[a] = (least + most) / 2; span[a + 3] = Math.max(1e-6, (most - least) / 2 * 1.0001);
  }
  const moved = new Int16Array(4 * n);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) moved[4 * i + a] = Math.round((d[a]![i]! - span[a]!) / span[a + 3]! * 32767);
  return { moved, span, halos: Float32Array.from(halosIn(sky, corner, BLOCK, z).slice(0, 512).flat()) };
}
// source: universe/sky/index.ts; erg/s/Hz
const SUN = .71 * solarLuminosityErgS / (lightSpeedUmS / .6166);
export interface PeopleAsk { seed: number; z: number; at: Vec3; radius: number; from?: number; to?: number }
export function peopleOf({ seed, z, at, radius, from: low, to: high }: PeopleAsk, sky: Sky = held(seed).sky): { rows: Float32Array<ArrayBuffer> } {
  const place = placeOf(at), e = sky.around(place, radius, { etaNow: z > 0 ? cosmos.etaMpc(z) : cosmos.etaNowMpc, s: 0, origin: place }, LEAST_HALO), from = between({ cell: [0, 0, 0], offset: [0, 0, 0] }, place), seen = readEntries(e, place, 20000).filter(s => { const x = s.at[0] + from[0]; return x >= (low ?? -Infinity) && x < (high ?? Infinity); }), rows = new Float32Array(12 * seen.length);
  seen.forEach((s, i) => {
    const size = Math.max(s.discKpc * (1 - s.ball[4]!) + s.ballKpc * s.ball[4]!, 1e-3) * 1e-3 * (1 + z), rgb = filmRgb(um => spectrumAt(s, um) * SUN * s.fade);
    rows.set([s.at[0] + from[0], s.at[1] + from[1], s.at[2] + from[2], size, ...s.axis, 0, ...rgb, 0], 12 * i);
  });
  return { rows };
}
