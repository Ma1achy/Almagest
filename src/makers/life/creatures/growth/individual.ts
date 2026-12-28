import { bellDraw, draw } from '../../../../core/random/chain';
import { YEAR_S, phase, rate, seconds, steps, window, type Moment } from '../../../../universe/time/clock';
import { cos, exp, pow } from '../../../../core/math/det';
import type { BaseBodyDesign } from './bases';
import { treeLeafDensity, treeNumberOf, treeTopless, type TreeLean } from './vary-tree';
import type { IndividualSpec, WorldLimitsInput, WoundSpec } from './types';

export interface EvaluatedIndividual {
  readonly id: string;
  readonly seed: number;
  readonly isCanonicalReference: boolean;
  readonly ageShare: number;
  readonly maturityShare: number;
  readonly senescenceShare: number;
  readonly sex: 'female' | 'male' | 'hermaphrodite' | 'none';
  readonly seasonPhase: number;
  readonly winterShare: number;
  readonly foodShare: number;
  readonly linearScale: number;
  readonly massMultiplier: number;
  readonly headNeotenyScale: number;
  readonly limbProportionScale: number;
  readonly muscleConditionScale: number;
  readonly fatReserveShare: number;
  readonly coatDepthScale: number;
  readonly foliageShare: number;
  readonly foliageAutumnTintShare: number;
  readonly hornDimorphismScale: number;
  readonly voicePitchScale: number;
  readonly postureStoopRad: number;
  readonly treeNumber: number;
  readonly treeLean: TreeLean;
  readonly treeCrownNarrowScale: number;
  readonly treeBrokenTopShare: number;
  readonly woundsByTarget: ReadonlyMap<string, WoundSpec>;
}

export const REFERENCE_ADULT_INDIVIDUAL: IndividualSpec = {
  id: 'reference-adult',
  seed: 0,
  ageShare: 0.55,
  sex: 'female',
  seasonPhase: 0.25,
  foodShare: 1,
  treeNumber: 0,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// source: Perlin 2002 C^2-continuous quintic smoothstep 6t^5 - 15t^4 + 10t^3 with zero 1st and 2nd derivatives at endpoints
export function quinticSmooth(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function partSproutScale(ageShare: number, sproutAgeShare: number): number {
  if (sproutAgeShare <= 0) return 1;
  // source: C^2-smooth bud-to-full-organ growth over 28% of lifespan starting from minimal embryonic bud 0.015 so zero discontinuity occurs at sproutAgeShare
  const span = Math.max(0.18, Math.min(0.36, 1 - sproutAgeShare));
  return 0.015 + 0.985 * quinticSmooth(sproutAgeShare, sproutAgeShare + span, ageShare);
}

export function resolveAgeShare(
  individual: IndividualSpec,
  moment: Moment,
  lifespanYr: number,
): number {
  if (individual.ageShare !== undefined) {
    return clamp(individual.ageShare, 0, 1);
  }
  const safeLifespanS = Math.max(60, lifespanYr * YEAR_S);
  if (individual.birthMoment !== undefined) {
    const elapsedS = seconds(moment - individual.birthMoment);
    return clamp(elapsedS / safeLifespanS, 0, 1);
  }
  const lifeSteps = steps(safeLifespanS);
  const offsetSteps = steps((draw(individual.seed, 'ind.birth-offset') * safeLifespanS) % safeLifespanS);
  return window(moment, lifeSteps, offsetSteps).share;
}

export function evaluateIndividual(
  base: BaseBodyDesign,
  individual: IndividualSpec,
  moment: Moment,
  world: WorldLimitsInput,
  lifespanYr: number,
  preserveOriginalExact = false,
): EvaluatedIndividual {
  if (preserveOriginalExact) {
    return {
      id: individual.id ?? `${base.id}-orig`,
      seed: individual.seed,
      isCanonicalReference: true,
      ageShare: 0.55,
      maturityShare: 1,
      senescenceShare: 0,
      sex: base.kind === 'plant' ? 'hermaphrodite' : 'female',
      seasonPhase: 0.25,
      winterShare: 0,
      foodShare: 1,
      linearScale: 1,
      massMultiplier: 1,
      headNeotenyScale: 1,
      limbProportionScale: 1,
      muscleConditionScale: 1,
      fatReserveShare: 0.12,
      coatDepthScale: 1,
      foliageShare: 1,
      foliageAutumnTintShare: 0,
      hornDimorphismScale: 1,
      voicePitchScale: 1,
      postureStoopRad: 0,
      treeNumber: 0,
      treeLean: [0, 0],
      treeCrownNarrowScale: 1,
      treeBrokenTopShare: 1,
      woundsByTarget: new Map(),
    };
  }

  const isRef =
    individual.seed === 0 &&
    individual.ageShare === 0.55 &&
    (individual.foodShare ?? 1) === 1 &&
    (!individual.wounds || individual.wounds.length === 0) &&
    individual.windVectorMS === undefined &&
    individual.lightDirection === undefined;

  const ageShare = resolveAgeShare(individual, moment, lifespanYr);

  // source: West, Brown & Enquist 2001 Nature 413:628-631 universal ontogenetic growth curve m(t)/M = (1 - (1 - (m0/M)^(1/4)) * exp(-k * t))^4 => linear L(t) ~ m(t)^(1/3) ~ (...)^(4/3)
  const birthLinear = base.kind === 'plant' ? 0.08 : base.kind === 'lith' ? 0.16 : 0.28;
  const birthQuarter = pow(birthLinear, 0.75);
  const growthRateK = base.kind === 'plant' ? 4.4 : 6.0;
  const rawWbe = (a: number) => pow(Math.max(1e-6, 1 - (1 - birthQuarter) * exp(-growthRateK * a)), 4 / 3);
  const wbeLinear = rawWbe(ageShare) / rawWbe(0.55);
  const maturityShare = quinticSmooth(0, 0.48, ageShare);
  const senescenceShare = quinticSmooth(0.80, 1.0, ageShare);

  const sex: EvaluatedIndividual['sex'] = individual.sex ?? (
    base.kind === 'plant'
      ? 'hermaphrodite'
      : base.kind === 'lith'
        ? 'none'
        : draw(individual.seed, 'ind.sex') < 0.5
          ? 'female'
          : 'male'
  );

  const sexMassDimorphism = isRef || sex === 'none' || sex === 'hermaphrodite'
    ? 1
    : sex === 'male'
      ? 1.04
      : 0.97;
  const individualGeneticLinear = isRef ? 1 : clamp(1 + 0.055 * bellDraw(individual.seed, 'ind.size'), 0.84, 1.18);

  const orbitalPeriodS = individual.orbitalPeriodS ?? YEAR_S;
  const seasonPhase = individual.seasonPhase !== undefined
    ? ((individual.seasonPhase % 1) + 1) % 1
    : phase(moment, rate(orbitalPeriodS));
  // source: seasonPhase 0.25 = summer peak, 0.75 = winter trough -> winterShare in [0, 1]
  const winterShare = 0.5 - 0.5 * cos(2 * Math.PI * (seasonPhase - 0.25));

  const foodShare = clamp(individual.foodShare ?? (isRef ? 1 : 0.92 + 0.18 * draw(individual.seed, 'ind.food')), 0.35, 1.65);
  const conditionMass = isRef ? 1 : (0.76 + 0.24 * foodShare) * (1 - 0.07 * senescenceShare) * (1 + (base.kind === 'animal' ? 0.06 * winterShare : 0));

  const linearScale = Math.max(0.05, wbeLinear * individualGeneticLinear * pow(sexMassDimorphism, 1 / 3));
  const massMultiplier = isRef ? 1 : Math.max(1e-4, pow(linearScale, 3) * conditionMass);

  // source: Huxley 1932 Problems of Relative Growth — negative cranial allometry (neoteny) in young vertebrates
  const headNeotenyScale = base.kind === 'animal' ? 1 + 0.28 * (1 - maturityShare) : 1;
  const limbProportionScale = base.kind === 'animal' && base.parts.some(p => p.role === 'leg') ? 1 + 0.09 * (1 - maturityShare) : 1;
  const muscleConditionScale = clamp((0.8 + 0.2 * foodShare) * (1 - 0.12 * senescenceShare), 0.5, 1.3);
  const fatReserveShare = clamp(0.06 + 0.10 * Math.max(0, foodShare - 0.6) + (base.kind === 'animal' ? 0.08 * winterShare : 0), 0.02, 0.32);
  const coatDepthScale = base.coatWord === 'fur' ? 1 + 0.45 * winterShare : 1;

  const isEvergreen = base.evergreen ?? (world.temperatureK > 294);
  const foliageShare = base.kind === 'plant'
    ? isEvergreen
      ? clamp(0.88 + 0.12 * (1 - winterShare), 0.4, 1)
      : clamp(1 - 0.92 * quinticSmooth(0.45, 0.85, winterShare), 0.06, 1)
    : 1;
  const foliageAutumnTintShare = base.kind === 'plant' && !isEvergreen
    ? quinticSmooth(0.22, 0.68, winterShare) * (1 - 0.5 * quinticSmooth(0.7, 0.98, winterShare))
    : 0;

  const hornDimorphismScale = (isRef ? 1 : sex === 'male' ? 1.18 : 0.86) * quinticSmooth(0.15, 0.55, ageShare);
  const voicePitchScale = pow(Math.max(0.02, linearScale), -0.85) * (sex === 'male' ? 0.88 : 1.04);
  const postureStoopRad = 0.14 * senescenceShare;

  const treeNumber = individual.treeNumber !== undefined
    ? individual.treeNumber
    : isRef
      ? 0
      : treeNumberOf(individual.seed);

  const windVec = individual.windVectorMS ?? [world.windSpeedMS ?? 0, 0, 0];
  const lightDir = individual.lightDirection ?? [0, 0, 1];
  const horizontalLightNorm = Math.hypot(lightDir[0], lightDir[1]);
  const phototropismGain = horizontalLightNorm > 1e-4 ? 0.08 / Math.max(0.35, lightDir[2] + horizontalLightNorm) : 0;
  const yieldFactor = base.leansShare ?? 0.85;
  const windGain = 0.012 * Math.sqrt(Math.max(0.1, world.airDensityKgM3 / 1.225));
  const slopeLean = individual.slopeLean ?? [0, 0];
  const leanX = clamp((windVec[0] * windGain + lightDir[0] * phototropismGain + slopeLean[0]) * yieldFactor * maturityShare, -0.125, 0.125);
  const leanY = clamp((windVec[1] * windGain + lightDir[1] * phototropismGain + slopeLean[1]) * yieldFactor * maturityShare, -0.125, 0.125);
  const crowding = clamp(individual.crowdingShare ?? 0, 0, 0.9);
  const treeCrownNarrowScale = (1 - 0.38 * crowding) * (treeNumber ? treeLeafDensity(treeNumber) : 1);
  const treeBrokenTopShare = base.kind === 'plant' && treeTopless(treeNumber) && ageShare > 0.6
    ? 1 - 0.16 * quinticSmooth(0.6, 0.78, ageShare)
    : 1;

  const woundsMap = new Map<string, WoundSpec>();
  for (const w of individual.wounds ?? []) {
    woundsMap.set(w.targetJointOrBone, {
      targetJointOrBone: w.targetJointOrBone,
      severityShare: clamp(w.severityShare, 0, 0.9),
      healedShare: clamp(w.healedShare, 0, 1),
    });
  }

  return {
    id: individual.id ?? `${base.id}-${individual.seed >>> 0}`,
    seed: individual.seed,
    isCanonicalReference: isRef,
    ageShare,
    maturityShare,
    senescenceShare,
    sex,
    seasonPhase,
    winterShare,
    foodShare,
    linearScale,
    massMultiplier,
    headNeotenyScale,
    limbProportionScale,
    muscleConditionScale,
    fatReserveShare,
    coatDepthScale,
    foliageShare,
    foliageAutumnTintShare,
    hornDimorphismScale,
    voicePitchScale,
    postureStoopRad,
    treeNumber,
    treeLean: [leanX, leanY],
    treeCrownNarrowScale,
    treeBrokenTopShare,
    woundsByTarget: woundsMap,
  };
}
