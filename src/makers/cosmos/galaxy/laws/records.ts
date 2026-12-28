import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { uniform } from '../../../../universe/census/chance';
import { ageGyr as ageAt } from '../../../../core/physics/cosmology';
import type { Formation } from '../../../../universe/census/formation';
import type { Galaxy } from '../../../../universe/census/galaxy';
import type { Moment } from '../../../../universe/time/clock';
import { drawnParams } from '../catalogue/census-drawn';
import { unevenScale } from '../physics/gas/flow/uneven';
import { SCATTERED } from '../generator';
import { MILKY_WAY_SCENARIO_ID } from '../catalogue/milky-way';
import { findScenario } from '../presets';
import { lightFor, stellarBudget } from '../physics/galaxy-model';
import { gasMasses } from '../physics/gas/masses';
import { PRESETS, defaultParams } from '../presets/procedural/index';
import type { ProceduralGalaxyParams } from '../types';
import { shapeFromCauses } from './structure/shape';
import type {
  GalaxyCausesRecord,
  GalaxyLawRecord,
  GalaxyLookRecord,
  GalaxyShapeRecord,
  NeighbourCause,
} from './types';

export const USUAL_LOOK: GalaxyLookRecord = {
  id: 'look:usual',
  name: 'Usual galaxy look',
  author: 'owner',
  scatteredShare: SCATTERED,
  cloudThreads: true,
  molecularRingStrength: 0,
  localBubbleStrength: 0,
};

export const MEASURED_LOOK: GalaxyLookRecord = {
  id: 'look:measured',
  name: 'Full scattered light look',
  author: 'hand',
  scatteredShare: 1,
  cloudThreads: false,
  molecularRingStrength: 0,
  localBubbleStrength: 0,
};

export const MILKY_WAY_LOOK: GalaxyLookRecord = {
  id: 'look:milky-way',
  name: 'Milky Way local neighbourhood record',
  author: 'hand',
  scatteredShare: 1,
  cloudThreads: false,
  molecularRingStrength: 1,
  localBubbleStrength: 1,
};

export function recordFromCensusGalaxy(
  galaxy: Galaxy,
  seed: number,
  address: string,
  referenceMoment: Moment = 0n,
  neighbours: readonly NeighbourCause[] = [],
  look: GalaxyLookRecord = MEASURED_LOOK,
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
            tiltDeg: 85 * uniform(galaxy.name, 60) ** 1.5,
          },
        }
      : {}),
    neighbours,
  };
  const baseShape = shapeFromCauses(causes, seed);
  const shape: GalaxyShapeRecord = {
    ...baseShape,
    discScaleKpc: galaxy.discScale,
    discHeightKpc: galaxy.discScale * galaxy.thickness,
    bulgeRadiusKpc: galaxy.bulgeRadius,
    bulgeAxisRatio: galaxy.spheroidAxis,
    armCount: galaxy.arms,
    armStrength: galaxy.armStrength,
    pitchDeg: galaxy.pitch,
    flocculence: galaxy.flocculence,
    barStrength: galaxy.bar,
    barLengthKpc: galaxy.barLength,
    innerRingStrength: Math.max(galaxy.ring, baseShape.innerRingStrength),
    outerRingStrength: Math.max(galaxy.outerRing, baseShape.outerRingStrength),
    unevenStrength: unevenScale(drawnParams(galaxy, undefined, seed)),
  };
  return {
    address,
    seed,
    referenceMoment,
    rBandLightLsun: galaxy.light.r,
    causes,
    shape,
    look,
  };
}

export function recordFromProceduralParams(
  params: ProceduralGalaxyParams,
  address = `preset/${params.seed}`,
  referenceMoment: Moment = 0n,
): GalaxyLawRecord {
  const budget = stellarBudget(params);
  const stellarMass = Math.max(1e7, budget.stellarMass);
  const bulgeShare = Math.max(0, Math.min(0.99, params.bulge));
  const kpcPerUnit = params.kpcPerUnit ?? (2.6 / SCENE_RD);
  const discScaleKpc = kpcPerUnit * SCENE_RD;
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
    : Math.max(stellarMass * 12, 1e12 * (stellarMass / 3.5e10) ** 1.35);
  const oh0 = params.gasOH?.[0] ?? 8.78;
  const ohGrad = params.gasOH?.[1] ?? -0.037;
  const dustMass = 0.007 * (h2Mass + 0.35 * hiMass) * 10 ** (oh0 - 8.69);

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

  const look: GalaxyLookRecord = (params.localBubble ?? 0) > 0
    ? MILKY_WAY_LOOK
    : params.generator === 'measured'
      ? MEASURED_LOOK
      : {
          ...USUAL_LOOK,
          scatteredShare: params.scatteredLight ?? USUAL_LOOK.scatteredShare,
          cloudThreads: params.cloudThreads ?? USUAL_LOOK.cloudThreads,
        };

  const baseShape = shapeFromCauses(causes, params.seed >>> 0, {
    unevenOverride: (params.localBubble ?? 0) > 0 ? 0 : (params.uneven ?? 0),
  });
  const shape: GalaxyShapeRecord = {
    ...baseShape,
    discScaleKpc,
    discHeightKpc: params.thick * kpcPerUnit * 0.55 * Math.sqrt(2 / Math.PI),
    bulgeRadiusKpc: params.bulgeSize * kpcPerUnit,
    bulgeAxisRatio: params.bulgeFlat,
    sersicN: params.sersicN,
    winding: (params.winding ?? 1) < 0 ? -1 : 1,
    armCount: params.arms,
    armStrength: params.armStrength,
    pitchDeg: params.pitchDeg,
    flocculence: params.flocc,
    barStrength: params.bar,
    barLengthKpc: params.barLen * kpcPerUnit,
    barAngleDeg: params.barAngleDeg ?? 0,
    warpStrength: params.warpStrength ?? 0,
    warpLineOfNodesDeg: params.warpAngleDeg ?? 0,
    innerRingStrength: params.ring,
    innerRingRadiusKpc: params.ringR * kpcPerUnit,
    outerRingStrength: params.outerRing ?? 0,
    nuclearRingStrength: params.nuclearRing ?? 0,
    collisionalRingStrength: params.collisionalRing ?? 0,
    polarRingStrength: params.polarRing ?? 0,
    lopsidedM1: params.lopsidedM1 ?? 0,
  };

  return {
    address,
    seed: params.seed >>> 0,
    referenceMoment,
    rBandLightLsun: params.intrinsicLum1e6LsunR * 1e6,
    drawn: params,
    causes,
    shape,
    look,
  };
}

export function proceduralParamsFromRecord(
  record: GalaxyLawRecord,
  formation?: Formation,
  censusGalaxy?: Galaxy,
): ProceduralGalaxyParams {
  if (censusGalaxy) return drawnParams(censusGalaxy, formation, record.seed);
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
    thick: Math.max(0.05, Math.min(0.45, (shape.discHeightKpc / kpcPerUnit) / (0.55 * Math.sqrt(2 / Math.PI)))),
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

export const USUAL_SPIRAL_RECORD: GalaxyLawRecord = recordFromProceduralParams(
  PRESETS.spiral,
  'record/usual-spiral',
);

export const MILKY_WAY_RECORD: GalaxyLawRecord = recordFromProceduralParams(findScenario(MILKY_WAY_SCENARIO_ID)!.params, 'record/milky-way');

export const BASE_GALAXY_RECORDS: readonly GalaxyLawRecord[] = [
  USUAL_SPIRAL_RECORD,
  MILKY_WAY_RECORD,
  recordFromProceduralParams(PRESETS.barred, 'record/barred-spiral'),
  recordFromProceduralParams(PRESETS.flocculent, 'record/flocculent-spiral'),
  recordFromProceduralParams(PRESETS.elliptical, 'record/giant-elliptical'),
];
