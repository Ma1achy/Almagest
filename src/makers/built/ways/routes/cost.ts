import { stepShare } from '../../../../core/physics/dynamics/stride';
import type { GroundSample, WayLayer } from '../ground-sample';
import type { MediumKind, WayBodyRecord } from '../record';

export type WayMode = 'walk' | 'wade' | 'swim' | 'climb' | 'fly' | 'burrow' | 'inside' | 'blocked';

export interface StepVerdict {
  blocked: boolean;
  costS: number;
  durationS: number;
  speedMps: number;
  mode: WayMode;
  why: string;
}

export interface CellCostSummary {
  blocked: boolean;
  costPerMetreS: number;
  relativeCost: number;
  mode: WayMode;
  why: string;
}

// source: Tobler 1993, Three Presentations on Geographical Analysis and Modeling, NCGIA TR 93-1.
const TOBLER_DECAY = 3.5;
const TOBLER_OFFSET = 0.05;
const TOBLER_AT_FLAT = Math.exp(-TOBLER_DECAY * TOBLER_OFFSET);
const TOBLER_PEAK_RATIO = 1 / TOBLER_AT_FLAT;

function toblerRatio(signedSlopeTan: number): number {
  return Math.exp(-TOBLER_DECAY * Math.abs(signedSlopeTan + TOBLER_OFFSET)) / TOBLER_AT_FLAT;
}

function mediumForBreath(
  who: WayBodyRecord,
  sample: GroundSample,
  layer: WayLayer,
  offsetFromSurfaceM: number
): MediumKind {
  const headHeightM = who.parts.body.heightM;
  if (who.parts.breath.medium === 'water') {
    const inLiquid = sample.waterDepthM >= headHeightM * 0.4 &&
      (layer === 'water' || (layer === 'ground' && offsetFromSurfaceM <= sample.waterDepthM));
    if (inLiquid) return 'water';
    return sample.pressurePa < 10 ? 'vacuum' : 'air';
  }
  if (layer === 'water' && -offsetFromSurfaceM > headHeightM * 0.5) return 'water';
  if (layer === 'ground' && sample.waterDepthM > headHeightM * 0.85 && !who.parts.water.canSwim) return 'water';
  if (sample.pressurePa < 10) return 'vacuum';
  return 'air';
}

function checkNeeds(
  who: WayBodyRecord,
  sample: GroundSample,
  medium: MediumKind,
  stepDurationS: number
): { blocked: boolean; multiplier: number; reasons: string[] } {
  const { breath, warmth, fear } = who.parts;
  const reasons: string[] = [];
  if (sample.kelvin < warmth.minKelvin || sample.kelvin > warmth.maxKelvin) {
    return { blocked: true, multiplier: Infinity, reasons: [`blocked: temperature ${sample.kelvin.toFixed(0)} K outside ${warmth.minKelvin}..${warmth.maxKelvin} K`] };
  }
  if (sample.fear > fear.maxFear) {
    return { blocked: true, multiplier: Infinity, reasons: [`blocked: fear ${sample.fear.toFixed(2)} exceeds limit ${fear.maxFear.toFixed(2)}`] };
  }
  const breathMismatch = breath.medium !== 'any' && breath.medium !== medium;
  const thinPressure = breath.medium === 'air' && sample.pressurePa < breath.minPressurePa;
  if (breathMismatch || thinPressure) {
    if (breath.holdSecondsS <= 0 || stepDurationS > breath.holdSecondsS * 0.5) {
      return {
        blocked: true,
        multiplier: Infinity,
        reasons: [thinPressure
          ? `blocked: pressure ${sample.pressurePa.toFixed(0)} Pa below breath minimum ${breath.minPressurePa} Pa`
          : `blocked: cannot breathe ${medium}`],
      };
    }
    reasons.push(`holding breath in ${medium}`);
  }
  let multiplier = breathMismatch || thinPressure ? 2.2 : 1;
  if (sample.kelvin < warmth.comfortLowKelvin) {
    const cold = (warmth.comfortLowKelvin - sample.kelvin) * warmth.coldCostPerK;
    multiplier += cold;
    if (cold > 0.15) reasons.push(`cold ${sample.kelvin.toFixed(0)} K (+${(cold * 100).toFixed(0)}%)`);
  } else if (sample.kelvin > warmth.comfortHighKelvin) {
    const hot = (sample.kelvin - warmth.comfortHighKelvin) * warmth.heatCostPerK;
    multiplier += hot;
    if (hot > 0.15) reasons.push(`heat ${sample.kelvin.toFixed(0)} K (+${(hot * 100).toFixed(0)}%)`);
  }
  if (sample.fear > 0 && fear.hazardWeight > 0) {
    const fearPenalty = sample.fear * fear.hazardWeight;
    multiplier += fearPenalty;
    if (fearPenalty > 0.15) reasons.push(`fear ${sample.fear.toFixed(2)} (+${(fearPenalty * 100).toFixed(0)}%)`);
  }
  return { blocked: false, multiplier, reasons };
}

function roadFactor(who: WayBodyRecord, roadUse: number): number {
  if (!(roadUse > 0)) return 1;
  const { discountAtFullUse, wearWeight } = who.parts.roads;
  if (!(wearWeight > 0) || discountAtFullUse >= 1) return 1;
  // source: logarithmic trail consolidation law from src/makers/life/alien/town-plans/grow.ts:40.
  const raw = 1 / (1 + wearWeight * Math.log2(1 + roadUse));
  return Math.max(discountAtFullUse, Math.min(1, raw));
}

function blockedVerdict(why: string): StepVerdict {
  return { blocked: true, costS: Infinity, durationS: Infinity, speedMps: 0, mode: 'blocked', why };
}

export function evaluateWayStep(
  who: WayBodyRecord,
  fromSample: GroundSample,
  toSample: GroundSample,
  fromLayer: WayLayer,
  toLayer: WayLayer,
  fromOffsetM: number,
  toOffsetM: number,
  horizontalM: number,
  heading?: Vector3
): StepVerdict {
  const { body, land, water, climb, air, burrow, inside, fear } = who.parts;
  const worldFromZ = (fromLayer === 'water' && fromSample.waterSurfaceM !== null ? fromSample.waterSurfaceM : fromSample.heightM) + fromOffsetM;
  const worldToZ = (toLayer === 'water' && toSample.waterSurfaceM !== null ? toSample.waterSurfaceM : toSample.heightM) + toOffsetM;
  const dzM = worldToZ - worldFromZ;
  const distance3dM = Math.max(1e-4, Math.hypot(horizontalM, dzM));
  const runM = Math.max(1e-3, horizontalM);
  const signedGrade = dzM / runM;
  const slopeTan = Math.max(Math.abs(signedGrade), toSample.slopeTan);
  const b = toSample.building;

  if (b && toLayer !== 'air' && toLayer !== 'burrow') {
    if (b.blockedWall) {
      const fitsDoor = inside.useDoors && b.doorWidthM >= body.widthM && b.doorHeightM >= body.heightM;
      const climbsWall = climb.enabled && climb.buildingWall && b.ceilingHeightM <= climb.maxClimbM;
      if (!fitsDoor && !climbsWall) {
        return blockedVerdict(
          b.doorWidthM > 0
            ? `blocked: body ${body.widthM.toFixed(2)}x${body.heightM.toFixed(2)} m exceeds door ${b.doorWidthM.toFixed(2)}x${b.doorHeightM.toFixed(2)} m`
            : 'blocked: solid building wall'
        );
      }
    }
    if (b.indoor && toLayer === 'inside') {
      if (!inside.canEnterBuildings) return blockedVerdict('blocked: body does not enter buildings');
      if (b.ceilingHeightM > 0 && body.heightM > b.ceilingHeightM) {
        return blockedVerdict(`blocked: body height ${body.heightM.toFixed(2)} m exceeds ceiling ${b.ceilingHeightM.toFixed(2)} m`);
      }
    }
  }

  let mode: WayMode = 'walk';
  let speedMps = 0;
  let effort = 1;
  const reasons: string[] = [];

  if (toLayer === 'air') {
    if (!air.enabled) return blockedVerdict('blocked: cannot fly');
    const clearanceM = toOffsetM;
    const obstacleTopM = Math.max(toSample.treeHeightM, b?.ceilingHeightM ?? 0, toSample.waterDepthM);
    if (clearanceM < Math.max(air.minClearanceM, obstacleTopM + body.heightM * 0.5)) {
      return blockedVerdict(`blocked: air clearance ${clearanceM.toFixed(1)} m below safe obstacle height`);
    }
    if (clearanceM > air.maxAltitudeM) {
      return blockedVerdict(`blocked: altitude ${clearanceM.toFixed(0)} m exceeds ceiling ${air.maxAltitudeM} m`);
    }
    // source: barometric scale height ~8500 m thins ambient density aloft.
    const densityAloft = toSample.airDensityKgM3 * Math.exp(-Math.max(0, clearanceM) / 8500);
    if (densityAloft < air.minAirDensityKgM3) {
      return blockedVerdict(`blocked: air density ${densityAloft.toFixed(3)} kg/m3 below flight minimum ${air.minAirDensityKgM3}`);
    }
    mode = 'fly';
    speedMps = air.speedMps;
    effort = air.effort + Math.max(0, dzM) * air.climbEffortPerM / Math.max(1, distance3dM) * air.speedMps;
    reasons.push(`flying at ${clearanceM.toFixed(0)} m`);
  } else if (toLayer === 'burrow') {
    if (!burrow.enabled) return blockedVerdict('blocked: cannot burrow');
    const depthM = Math.max(0, -toOffsetM);
    if (depthM > burrow.maxDepthM) return blockedVerdict(`blocked: burrow depth ${depthM.toFixed(1)} m exceeds ${burrow.maxDepthM} m`);
    if (toSample.waterDepthM > 0.05) return blockedVerdict('blocked: flooded ground cannot be burrowed');
    if (toSample.loose < burrow.minLoose) {
      return blockedVerdict(`blocked: ground looseness ${toSample.loose.toFixed(2)} too hard to burrow (min ${burrow.minLoose})`);
    }
    mode = 'burrow';
    speedMps = burrow.speedMps * (0.5 + 0.5 * toSample.loose);
    effort = burrow.effort / Math.max(0.3, toSample.loose);
    reasons.push(`burrowing ${depthM.toFixed(1)} m deep`);
  } else if (toLayer === 'canopy') {
    if (!climb.enabled) return blockedVerdict('blocked: cannot climb into canopy');
    if (toSample.treeCover < climb.treeCoverMin || toSample.treeHeightM < body.heightM) {
      return blockedVerdict(`blocked: tree cover ${toSample.treeCover.toFixed(2)} below canopy minimum ${climb.treeCoverMin}`);
    }
    if (toSample.treeHeightM > climb.maxClimbM && fromLayer !== 'canopy') {
      return blockedVerdict(`blocked: canopy ${toSample.treeHeightM.toFixed(1)} m higher than climb limit ${climb.maxClimbM} m`);
    }
    mode = 'climb';
    speedMps = climb.speedMps;
    effort = climb.effort;
    reasons.push(`canopy travel (cover ${toSample.treeCover.toFixed(2)})`);
  } else if (toLayer === 'water' || (toSample.waterDepthM > 0 && (!water.canWade || toSample.waterDepthM > water.wadeDepthM))) {
    if (!water.canSwim) {
      return blockedVerdict(`blocked: water depth ${toSample.waterDepthM.toFixed(2)} m exceeds wade limit ${water.wadeDepthM.toFixed(2)} m and cannot swim`);
    }
    if (toSample.waterDepthM < water.swimMinDepthM) {
      return blockedVerdict(`blocked: water depth ${toSample.waterDepthM.toFixed(2)} m shallower than swim minimum ${water.swimMinDepthM.toFixed(2)} m`);
    }
    const submergeDepthM = Math.max(0, -toOffsetM);
    if (submergeDepthM > toSample.waterDepthM + 1e-3 || submergeDepthM > water.swimMaxDepthM) {
      return blockedVerdict(`blocked: dive depth ${submergeDepthM.toFixed(1)} m exceeds limit ${Math.min(toSample.waterDepthM, water.swimMaxDepthM).toFixed(1)} m`);
    }
    mode = 'swim';
    speedMps = water.swimSpeedMps;
    effort = water.swimEffort;
    reasons.push(`swimming in ${toSample.waterDepthM.toFixed(1)} m water`);
  } else {
    if (!land.enabled) return blockedVerdict('blocked: cannot move on dry land');
    const steps = land.leastStep === undefined ? 1 : stepShare(toSample.grip, slopeTan > land.maxSlopeTan ? 0 : slopeTan, land.minGrip);
    if (land.leastStep === undefined ? toSample.grip < land.minGrip : steps < land.leastStep) {
      return blockedVerdict(`blocked: surface grip ${toSample.grip.toFixed(2)} below minimum ${(land.leastStep === undefined ? land.minGrip : land.minGrip * land.leastStep + slopeTan).toFixed(2)}`);
    }
    const needsStepClimb = toSample.stepM > land.maxStepM;
    const needsSlopeClimb = slopeTan > land.maxSlopeTan;
    if (needsStepClimb || needsSlopeClimb) {
      const climbableStep = climb.enabled && toSample.stepM <= climb.maxClimbM && (!b?.blockedWall || climb.buildingWall);
      const climbableSlope = climb.enabled && Math.abs(dzM) <= climb.maxClimbM && slopeTan <= 2.8 && (toSample.grip >= 0.4 || toSample.treeCover >= climb.treeCoverMin || climb.buildingWall);
      if ((needsStepClimb && !climbableStep) || (needsSlopeClimb && !climbableSlope)) {
        return blockedVerdict(
          needsStepClimb
            ? `blocked: step ${toSample.stepM.toFixed(2)} m exceeds max step ${land.maxStepM.toFixed(2)} m`
            : `blocked: slope ${slopeTan.toFixed(2)} exceeds max slope ${land.maxSlopeTan.toFixed(2)}`
        );
      }
      mode = 'climb';
      speedMps = climb.speedMps;
      effort = climb.effort * (1 + 0.35 * slopeTan);
      reasons.push(`climbing ${needsStepClimb ? `step ${toSample.stepM.toFixed(2)} m` : `slope ${slopeTan.toFixed(2)}`}`);
    } else if (toSample.waterDepthM > 0.01) {
      if (!water.canWade || toSample.waterDepthM > water.wadeDepthM) {
        return blockedVerdict(`blocked: water ${toSample.waterDepthM.toFixed(2)} m exceeds wade depth ${water.wadeDepthM.toFixed(2)} m`);
      }
      mode = 'wade';
      const depthShare = toSample.waterDepthM / Math.max(0.05, water.wadeDepthM);
      speedMps = land.speedMps * toblerRatio(signedGrade) * (1 - 0.55 * depthShare);
      effort = land.baseEffort * water.wadeEffort * (1 + (slopeTan / land.gradeSlopeTan) ** 2);
      reasons.push(`wading ${toSample.waterDepthM.toFixed(2)} m water`);
    } else {
      mode = toLayer === 'inside' && b?.indoor ? 'inside' : 'walk';
      const gripDrag = land.leastStep !== undefined ? steps : toSample.grip < 0.4 ? 0.75 + 0.625 * toSample.grip : 1;
      if (steps < 1) reasons.push(`short steps, ${Math.round(100 * steps)}% of the usual ones`);
      speedMps = land.speedMps * toblerRatio(signedGrade) * gripDrag;
      // source: Minetti et al. 2002, J. Appl. Physiol. 93:1039, quadratic metabolic cost growth over optimal grade.
      effort = land.baseEffort * (mode === 'inside' ? inside.indoorEffort : 1) * (1 + (slopeTan / land.gradeSlopeTan) ** 2);
      if (fear.steepDropWeight > 0 && toSample.maxHeightM - toSample.minHeightM > 1.5 * land.maxStepM + 2) {
        const dropPenalty = 0.15 * fear.steepDropWeight * Math.min(2, slopeTan);
        effort += dropPenalty;
        if (dropPenalty > 0.2) reasons.push('exposed drop');
      }
      if (fear.exposureWeight > 0 && toLayer === 'ground' && toSample.treeCover < 0.1 && !b?.indoor) {
        effort += 0.2 * fear.exposureWeight;
      }
      const worn = roadFactor(who, Math.min(fromSample.roadUse, toSample.roadUse) * 0.5 + toSample.roadUse * 0.5);
      if (worn < 0.98) {
        effort *= worn;
        reasons.push(`road use ${toSample.roadUse.toFixed(1)} (${Math.round((1 - worn) * 100)}% cheaper)`);
      }
      if (slopeTan > land.gradeSlopeTan) reasons.push(`slope ${slopeTan.toFixed(2)}`);
    }
  }

  const drift = mode === 'fly' ? toSample.windMS : mode === 'swim' ? toSample.waterFlowMps : undefined;
  if (heading && drift) {
    // source: velocity addition resolved along the course and across it
    const alongMS = dot(drift, heading), crossflow = sub(drift, scale(heading, alongMS));
    const alongSquared = speedMps ** 2 - dot(crossflow, crossflow);
    if (alongSquared < 0 || Math.sqrt(alongSquared) + alongMS <= 0)
      return blockedVerdict(mode === 'fly' ? 'blocked: cannot hold course in this wind' : 'blocked: cannot hold course in this current');
    speedMps = Math.sqrt(alongSquared) + alongMS;
    if (alongMS || dot(crossflow, crossflow)) reasons.push(mode === 'fly' ? 'wind along this course' : 'current along this course');
  }
  if (!(speedMps > 1e-5)) return blockedVerdict('blocked: zero speed');
  const durationS = distance3dM / speedMps;
  const medium = mediumForBreath(who, toSample, toLayer, toOffsetM);
  const needs = checkNeeds(who, toSample, medium, durationS);
  if (needs.blocked) return blockedVerdict(needs.reasons[0]!);
  reasons.push(...needs.reasons);

  if (fromLayer !== toLayer) effort += 0.25;
  const costS = durationS * effort * needs.multiplier;
  return {
    blocked: false,
    costS,
    durationS,
    speedMps,
    mode,
    why: reasons.length ? `${mode}: ${reasons.join(', ')}` : `${mode}: clear level way`,
  };
}

export function minimumCostPerMetreS(who: WayBodyRecord): number {
  const { land, water, climb, air, burrow, inside, roads } = who.parts;
  let bestSpeedMps = 0;
  let leastEffort = Infinity;
  if (land.enabled) {
    bestSpeedMps = Math.max(bestSpeedMps, land.speedMps * TOBLER_PEAK_RATIO);
    leastEffort = Math.min(leastEffort, land.baseEffort * Math.min(1, inside.canEnterBuildings ? inside.indoorEffort : 1) * roads.discountAtFullUse);
  }
  if (water.canSwim) {
    bestSpeedMps = Math.max(bestSpeedMps, water.swimSpeedMps);
    leastEffort = Math.min(leastEffort, water.swimEffort);
  }
  if (climb.enabled) {
    bestSpeedMps = Math.max(bestSpeedMps, climb.speedMps);
    leastEffort = Math.min(leastEffort, climb.effort);
  }
  if (air.enabled) {
    bestSpeedMps = Math.max(bestSpeedMps, air.speedMps);
    leastEffort = Math.min(leastEffort, air.effort);
  }
  if (burrow.enabled) {
    bestSpeedMps = Math.max(bestSpeedMps, burrow.speedMps);
    leastEffort = Math.min(leastEffort, burrow.effort);
  }
  if (!(bestSpeedMps > 0) || !Number.isFinite(leastEffort)) return 0;
  // source: cube-sphere minimum metric factor and sub-radius burrow/sea ratio keep chord heuristic strictly admissible.
  return (leastEffort / bestSpeedMps) * 0.92;
}

export function cellTraversalSummary(
  who: WayBodyRecord,
  sample: GroundSample,
  layer: WayLayer = 'ground',
  offsetFromSurfaceM = 0
): CellCostSummary {
  const step = evaluateWayStep(who, sample, sample, layer, layer, offsetFromSurfaceM, offsetFromSurfaceM, 1);
  if (step.blocked) return { blocked: true, costPerMetreS: Infinity, relativeCost: Infinity, mode: 'blocked', why: step.why };
  const baseline = Math.max(1e-6, minimumCostPerMetreS(who) / 0.92);
  return {
    blocked: false,
    costPerMetreS: step.costS,
    relativeCost: step.costS / baseline,
    mode: step.mode,
    why: step.why,
  };
}
import { dot, sub, scale, type Vector3 } from '../../../../core/math/vec';
