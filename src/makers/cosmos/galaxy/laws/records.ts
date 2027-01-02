import { once } from '../../../../core/memory/once';
import * as det from '../../../../core/math/det';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { uniform } from '../../../../universe/census/chance';
import { ageGyr as ageAt } from '../../../../core/physics/cosmology';
import type { Formation } from '../../../../universe/census/formation';
import type { Galaxy } from '../../../../universe/census/galaxy';
import type { Moment } from '../../../../universe/time/clock';
import { drawnParams } from '../catalogue/census-drawn';
import { SCATTERED_SEEN } from '../generator';
import { MILKY_WAY_SCENARIO_ID } from '../catalogue/milky-way';
import { THIN_HZ_PER_THICK } from '../catalogue/real-galaxies';
import { findScenario, withGenerator } from '../presets';
import { lightFor, stellarBudget } from '../physics/galaxy-model';
import { gasMasses } from '../physics/gas/masses';
import { PRESETS, defaultParams } from '../presets/procedural/index';
import type { ProceduralGalaxyParams } from '../types';
import { drawnShape } from './structure/drawn-shape';
import type {
  GalaxyCausesRecord,
  GalaxyLawRecord,
  GalaxyLookRecord,
  NeighbourCause,
} from './types';

export const MEASURED_LOOK: GalaxyLookRecord = {
  id: 'look:measured',
  name: 'Full scattered light look',
  author: 'hand',
  scatteredShare: 1,
  cloudThreads: false,
  molecularRingStrength: 0,
  localBubbleStrength: 0,
};

export const CENSUS_LOOK: GalaxyLookRecord = { ...MEASURED_LOOK, id: 'look:census', name: 'Dark lanes look', scatteredShare: SCATTERED_SEEN };

export const MILKY_WAY_LOOK: GalaxyLookRecord = {
  id: 'look:milky-way',
  name: 'Milky Way local neighbourhood record',
  author: 'hand',
  scatteredShare: SCATTERED_SEEN,
  cloudThreads: false,
  molecularRingStrength: 1,
  localBubbleStrength: 1,
};

export function recordFromCensusGalaxy(
  galaxy: Galaxy,
  seed: number,
  address: string,
  referenceMoment: Moment = 0n,
  options: { readonly neighbours?: readonly NeighbourCause[]; readonly look?: GalaxyLookRecord; readonly formation?: Formation } = {},
): GalaxyLawRecord {
  const causes: GalaxyCausesRecord = {
    stellarMassMsun: galaxy.stars,
    haloMassMsun: galaxy.halo,
    spinLambda: galaxy.spin,
    hiMassMsun: galaxy.hi,
    h2MassMsun: galaxy.h2,
    dustMassMsun: galaxy.dust,
    sfrMsunPerYr: galaxy.sfr,
    bulgeShare: galaxy.bulge,
    settled: galaxy.settled,
    cosmicTimeGyr: galaxy.t,
    redshiftZ: galaxy.z,
    centralOh12: galaxy.oxygen - galaxy.gradient * 1.678 * galaxy.discScale,
    ohGradientDexPerKpc: galaxy.gradient,
    meanStellarAgeGyr: galaxy.age,
    meanStellarMetalsDex: galaxy.metals,
    blackHoleMassMsun: galaxy.blackHole,
    eddingtonRatio: galaxy.eddington,
    ...(galaxy.last
      ? {
          lastMeeting: {
            timeOffsetGyr: galaxy.last.t - galaxy.t,
            massRatio: galaxy.last.ratio,
            gasShare: galaxy.last.gas,
            radiality: 0.35 + 0.6 * uniform(galaxy.name, 71),
            tiltDeg: 180 * uniform(galaxy.name, 72),
          },
        }
      : {}),
    ...(galaxy.next
      ? {
          nextMeeting: {
            timeOffsetGyr: galaxy.next.t - galaxy.t,
            massRatio: galaxy.next.ratio,
            gasShare: galaxy.next.gas,
            radiality: 0.5,
            tiltDeg: 85 * det.pow(uniform(galaxy.name, 60), 1.5),
          },
        }
      : {}),
    neighbours: options.neighbours ?? [],
  };
  const drawn = drawnParams(galaxy, options.formation, seed);
  return {
    address,
    seed,
    referenceMoment,
    rBandLightLsun: galaxy.light.r,
    drawn,
    causes,
    shape: { ...drawnShape(causes, drawn, seed), barLengthKpc: galaxy.barLength },
    censusKind: galaxy.kind,
    look: options.look ?? CENSUS_LOOK,
  };
}

export function recordFromProceduralParams(
  asked: ProceduralGalaxyParams,
  address = `preset/${asked.seed}`,
  referenceMoment: Moment = 0n,
): GalaxyLawRecord {
  const params = withGenerator(asked, 'measured'), budget = stellarBudget(params);
  const stellarMass = Math.max(1, budget.stellarMass);
  const bulgeShare = Math.max(0, Math.min(0.99, params.bulge));
  const phases = params.gasFraction === 0
    ? { mHI: 0, mH2: 0, depletion: 2e9 }
    : gasMasses(stellarMass, bulgeShare, params.knots, params.seed >>> 0, params.quenchRadius);
  let hiMass = phases.mHI;
  let h2Mass = phases.mH2;
  if (params.gasFraction !== undefined && params.gasFraction > 0 && hiMass + h2Mass > 0) {
    const f = Math.max(0, Math.min(0.95, params.gasFraction));
    const scale = (stellarMass * f) / ((1 - f) * (hiMass + h2Mass));
    hiMass *= scale;
    h2Mass *= scale;
  }
  if (params.molecularFraction !== undefined && hiMass + h2Mass > 0) {
    const tot = hiMass + h2Mass;
    const fMol = Math.max(0, Math.min(1, params.molecularFraction));
    h2Mass = tot * fMol;
    hiMass = tot * (1 - fMol);
  }
  const sfr = params.starFormationRate ?? (h2Mass > 0 ? h2Mass / phases.depletion : 0);
  // source: Moster, Naab & White 2013 MNRAS 428 3121 stellar-to-halo mass scaling near z = 0
  const haloMass = (params.localBubble ?? 0) > 0
    ? 1.0e12
    : Math.max(stellarMass * 12, 1e12 * det.pow((stellarMass / 3.5e10), 1.35));
  const oh0 = params.gasOH?.[0] ?? 8.78;
  const ohGrad = params.gasOH?.[1] ?? -0.037;
  const dustMass = 0.007 * (h2Mass + 0.35 * hiMass) * det.pow10((oh0 - 8.69));

  const causes: GalaxyCausesRecord = {
    stellarMassMsun: stellarMass,
    haloMassMsun: haloMass,
    spinLambda: 0.035,
    hiMassMsun: hiMass,
    h2MassMsun: h2Mass,
    dustMassMsun: dustMass,
    sfrMsunPerYr: sfr,
    bulgeShare,
    settled: bulgeShare > 0.7 ? 0.5 : 0.78,
    cosmicTimeGyr: ageAt(0),
    redshiftZ: 0,
    centralOh12: oh0,
    ohGradientDexPerKpc: ohGrad,
    meanStellarAgeGyr: bulgeShare > 0.7 ? 10.5 : 5.8,
    meanStellarMetalsDex: 0,
    blackHoleMassMsun: Math.max(1e5, 0.0025 * stellarMass * Math.max(0.05, bulgeShare)),
    eddingtonRatio: params.agnStrength ? 0.05 * params.agnStrength : 1e-4,
    neighbours: [],
  };

  const look: GalaxyLookRecord = (params.localBubble ?? 0) > 0 ? MILKY_WAY_LOOK : { ...CENSUS_LOOK, scatteredShare: params.scatteredLight ?? CENSUS_LOOK.scatteredShare };
  return {
    address,
    seed: params.seed >>> 0,
    referenceMoment,
    rBandLightLsun: params.intrinsicLum1e6LsunR * 1e6,
    drawn: params,
    causes,
    shape: drawnShape(causes, params, params.seed >>> 0),
    look,
  };
}

export function proceduralParamsFromRecord(record: GalaxyLawRecord): ProceduralGalaxyParams {
  if (record.drawn) return { ...record.drawn };
  const { causes, shape, look } = record;
  const round = causes.bulgeShare > 0.7;
  const kpcPerUnit = round ? shape.bulgeRadiusKpc / 0.4 : shape.discScaleKpc / SCENE_RD;
  const gasTotal = causes.hiMassMsun + causes.h2MassMsun;
  const p = defaultParams({
    seed: record.seed,
    kpcPerUnit,
    winding: shape.winding,
    bulge: causes.bulgeShare,
    bulgeSize: Math.max(0.03, Math.min(0.8, shape.bulgeRadiusKpc / kpcPerUnit)),
    bulgeFlat: shape.bulgeAxisRatio,
    sersicN: shape.sersicN,
    thick: Math.max(0.05, Math.min(0.45, (shape.discHeightKpc / kpcPerUnit) / THIN_HZ_PER_THICK)),
    arms: shape.armCount,
    armStrength: shape.armStrength,
    flocc: shape.flocculence,
    pitchDeg: shape.pitchDeg,
    bar: shape.barStrength,
    barLen: shape.barStrength > 0 ? Math.max(0.25, Math.min(1.2, shape.barLengthKpc / kpcPerUnit)) : 0.55,
    barAngleDeg: shape.barAngleDeg,
    ring: shape.innerRingStrength,
    ringR: Math.max(0.35, Math.min(1.4, shape.innerRingRadiusKpc / kpcPerUnit)),
    outerRing: shape.outerRingStrength,
    nuclearRing: shape.nuclearRingStrength,
    collisionalRing: shape.collisionalRingStrength,
    polarRing: shape.polarRingStrength,
    lopsidedM1: shape.lopsidedM1,
    warpStrength: shape.warpStrength,
    warpAngleDeg: shape.warpLineOfNodesDeg,
    uneven: shape.unevenStrength,
    gasFraction: gasTotal > 0 ? gasTotal / (gasTotal + causes.stellarMassMsun) : 0,
    molecularFraction: gasTotal > 0 ? causes.h2MassMsun / gasTotal : 0,
    starFormationRate: causes.sfrMsunPerYr,
    gasOH: [causes.centralOh12, causes.ohGradientDexPerKpc],
    scatteredLight: look.scatteredShare,
    cloudThreads: look.cloudThreads,
    molecularRing: look.molecularRingStrength,
    localBubble: look.localBubbleStrength,
  });
  p.intrinsicLum1e6LsunR = (record.rBandLightLsun > 0 ? record.rBandLightLsun : lightFor(p, causes.stellarMassMsun)) / 1e6;
  return p;
}

const uneven = (params: ProceduralGalaxyParams, name: string) => once(() => recordFromProceduralParams({ ...params, uneven: 1 }, 'record/' + name));

export const milkyWayRecord = once((): GalaxyLawRecord => recordFromProceduralParams(findScenario(MILKY_WAY_SCENARIO_ID)!.params, 'record/milky-way'));
export const usualSpiralRecord = uneven(PRESETS.spiral, 'usual-spiral');

// source: MEASURED in Node (2 January 2027, d56c6b0ecf, load 20 to 34), 35 to 40 ms of a hand that opens with the matter of a galaxy went to these nine, of which a visit reads one or none
const BASE_RECORDS: ReadonlyMap<string, () => GalaxyLawRecord> = new Map([
  ['usual-spiral', usualSpiralRecord],
  ['milky-way', milkyWayRecord],
  ['barred-spiral', uneven(PRESETS.barred, 'barred-spiral')],
  ['flocculent-spiral', uneven(PRESETS.flocculent, 'flocculent-spiral')],
  ['giant-elliptical', once(() => recordFromProceduralParams(PRESETS.elliptical, 'record/giant-elliptical'))],
  ['long-tails', uneven(PRESETS.antennae_merger, 'long-tails')],
  ['irregular', uneven(PRESETS.dwarf_irr, 'irregular')],
  ['lenticular', uneven(PRESETS.quenched_s0, 'lenticular')],
  ['edge-on', uneven(PRESETS.edge_on, 'edge-on')],
]);
export const baseGalaxyRecord = (address: string) => BASE_RECORDS.get(address.replace(/^record\//, ''))?.();
export const baseGalaxyRecordAt = (number: number) => [...BASE_RECORDS.values()][number]?.();
export const baseGalaxyRecords = once((): readonly GalaxyLawRecord[] => [...BASE_RECORDS.values()].map(record => record()));
