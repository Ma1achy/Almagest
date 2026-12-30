import { kepler3 } from '../../../core/physics/orbits/period';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Common } from '../../../universe/common';
import { PHYSICS } from './constants';
import { assembleStarLifeFace, type StarLifeFace } from './face';
import { strands as strandsOf } from './flight/arc';
import { seededStarArcField } from './flight/field-lines';
import { approvedArc, straightFlightS } from './flight/flown';
import { crowdAt, crowdDepth, LAND } from './flight/quarry';
import { seenCoverFromDirection } from './growth/cover';
import { evenly } from './growth/mat';
import { spreadToStarAt, type SpreadFault, type StarSpreadAsk } from './growth/spread';
import type { Vec3 } from './growth/surface-noise';
import { traceWindSpiralStrand } from './growth/wind-spiral';
import {
  DEFAULT_HUNTER_LETHAL_N2_BAR,
  evaluateHostSuitability,
  ruleStarOf,
  type HostReason,
  type StarHost,
} from './spread/host';
import { infection } from './spread/infection';
import { course as courseOf, grown, LAW, OWNERS, type Phase, type Stage } from './rules';

export interface DebugCoverMark {
  readonly positionM: Vec3;
  readonly coverShare01: number;
  readonly diameterM: number;
  readonly deck: 'upper-hungry' | 'lower-fed';
}

export interface DebugArcSegment {
  readonly fromM: Vec3;
  readonly toM: Vec3;
  readonly kind: 'outbound' | 'inbound' | 'field-line';
  readonly petrovaPowerW: number;
}

export interface StarLifeDebugOverlay {
  readonly stage: Stage;
  readonly coverMarks: readonly DebugCoverMark[];
  readonly arcSegments: readonly DebugArcSegment[];
  readonly quarryMark: { readonly positionM: Vec3; readonly opticalDepth: number; readonly radiusM: number } | null;
  readonly label: string;
}

const EVERY = 20;
const FIELD_LINES = 6;
// source: the slow wind of the Sun, some 400 km/s
const SLOW_WIND_MPS = 4e5;

export function buildStarLifeDebugOverlay(options: {
  readonly face: StarLifeFace;
  readonly host: StarHost;
  readonly planetAngleRad?: number;
  readonly markSamples?: number;
  readonly strandCount?: number;
}): StarLifeDebugOverlay {
  const { face, host } = options;
  if (face.stage === 'none' || face.coverMean <= 0) {
    return {
      stage: 'none',
      coverMarks: [],
      arcSegments: [],
      quarryMark: null,
      label: face.ancestors.present ? `Naked plasma (${face.ancestors.kinds.length} kinds)` : 'No star life',
    };
  }

  const sampleCount = Math.max(24, options.markSamples ?? 96);
  const dirs = evenly(sampleCount);
  const coverMarks: DebugCoverMark[] = [];
  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i]!;
    const localCover = face.coverAt(dir);
    if (localCover < 0.002) continue;
    const upper = i % 2 === 1;
    const deckRadiusM = host.radiusM * face.hungerHeightRadii(upper ? 0.1 : 0.85);
    coverMarks.push({
      positionM: [dir[0] * deckRadiusM, dir[1] * deckRadiusM, dir[2] * deckRadiusM],
      coverShare01: localCover,
      diameterM: 2 * host.radiusM * Math.sqrt(4 / sampleCount) * Math.sqrt(localCover),
      deck: upper ? 'upper-hungry' : 'lower-fed',
    });
  }

  const arcSegments: DebugArcSegment[] = [];
  let quarryMark: StarLifeDebugOverlay['quarryMark'] = null;

  if (face.sourceWorld) {
    const quarryWorld = host.worlds[face.sourceWorld.index]!;
    const angle = options.planetAngleRad ?? 0;
    const orbitM = quarryWorld.orbitAu * PHYSICS.astronomicalUnitM;
    const radii = (points: readonly Vec3[], kind: DebugArcSegment['kind'], petrovaPowerW: number) => {
      const inM = points.map(([x, y, z]): Vec3 => [x * host.radiusM, y * host.radiusM, z * host.radiusM]);
      inM.slice(1).forEach((toM, i) => arcSegments.push({ fromM: inM[i]!, toM, kind, petrovaPowerW }));
    };
    const { arc } = face;
    const yearDays = kepler3(orbitM, host.massKg) / PHYSICS.dayS;
    const straightS = straightFlightS(orbitM);
    const starField = seededStarArcField(host);
    const place = {
      field: starField,
      radiusM: host.radiusM,
      seed: face.origin?.originSeed ?? 1,
      strands: Math.max(8, options.strandCount ?? 12),
      planet: angle,
      au: quarryWorld.orbitAu,
      planetM: quarryWorld.radiusM,
      yearDays,
    };
    const line = approvedArc(
      place,
      arc.outboundCellsPerS,
      arc.inboundCellsPerS,
      arc.petrovaPowerOutW * straightS / Math.max(arc.flightDurationS, 1),
      arc.petrovaPowerBackW * straightS / Math.max(arc.flightBackS, 1),
    );
    for (const outbound of [true, false]) {
      for (const strand of strandsOf(line, outbound)) {
        radii(
          strand.W.filter((_, i) => i % EVERY === 0 || i === strand.W.length - 1),
          outbound ? 'outbound' : 'inbound',
          strand.share * (outbound ? arc.petrovaPowerOutW : arc.petrovaPowerBackW),
        );
      }
    }
    for (let s = 0; s < FIELD_LINES; s++) {
      const az = 2 * Math.PI * s / FIELD_LINES;
      const polar = s % 2 === 0 ? 1 : -1;
      radii(traceWindSpiralStrand({
        starField,
        starRadiusM: host.radiusM,
        starRotationPeriodS: Math.max(host.rotationPeriodS, PHYSICS.dayS),
        windSpeedMps: SLOW_WIND_MPS,
        planetOrbitM: orbitM,
        planetAngleRad: angle,
        planetRadiusM: quarryWorld.radiusM,
        planetDipoleTesla: quarryWorld.magneticDipoleTesla ?? 0,
        startDirection: [0.28 * Math.cos(az), 0.28 * Math.sin(az), polar * 0.96],
      }).pointsRadii, 'field-line', 0);
    }

    const tau = crowdDepth({ out: face.arc.outboundCellsPerS }, quarryWorld.radiusM);
    quarryMark = {
      positionM: [orbitM * Math.cos(angle), orbitM * Math.sin(angle), 0],
      opticalDepth: tau,
      radiusM: quarryWorld.radiusM * 1.02,
    };
  }

  const pct = (100 * face.coverMean).toFixed(2);
  return {
    stage: face.stage,
    coverMarks,
    arcSegments,
    quarryMark,
    label: `Astrophage ${face.stage} (${pct}% mean, ${(100 * face.orbitalPlaneCover).toFixed(2)}% plane)`,
  };
}

export interface TimelinePoint {
  readonly year: number;
  readonly stage: Stage;
  readonly coverMean: number;
  readonly orbitalPlaneCover: number;
  readonly polarCover: number;
  readonly hunterPresent: boolean;
  readonly cause: Phase['cause'];
}

// source: free: when the story is told, in shares of the time to the bloom
const TOLD_AT = [0, 0.4, 0.8, 0.95, 1.001, 1.02, 1.05, 1.1, 1.3] as const;

export function buildStageTimeline(options: {
  readonly host: StarHost;
  readonly seed: number;
  readonly isHomeBalance: boolean;
  readonly hunterArrivalYear?: number | null;
  readonly years?: readonly number[];
}): readonly TimelinePoint[] {
  const how: Common = { imagined: 1, peoples: 0 };
  const suitability = evaluateHostSuitability(options.host, how);
  if (!suitability.quarryWorld) return [];
  const star = ruleStarOf(options.host);
  const landed = courseOf(star, 0, options.seed, -1, 0, options.seed, OWNERS);
  if (!landed) return [];
  const course = { ...landed, home: options.isHomeBalance, hunter: options.hunterArrivalYear ?? Infinity };
  const bloomYear = grown(course.first, course.K, course.r, LAW.bloom);
  const sampleYears = options.years ?? TOLD_AT.map(share => share * bloomYear);
  return sampleYears.map((year): TimelinePoint => {
    const snap = infection(star, course, year, OWNERS);
    return {
      year,
      stage: snap.stage,
      coverMean: snap.cover,
      orbitalPlaneCover: seenCoverFromDirection([1, 0, 0], snap.cover, 0, options.seed),
      polarCover: seenCoverFromDirection([0, 0, 1], snap.cover, 0, options.seed),
      hunterPresent: snap.predator,
      cause: snap.cause,
    };
  });
}

export const REASON_ENGLISH: Readonly<Record<HostReason, string>> = {
  'imagined-life-off': 'Imagined life is off in this universe.',
  'star-too-young-for-ancestors': 'Star is under 1 billion years old: too young for plasma helices to evolve.',
  'star-too-stormy-for-ancestors': 'Frequent young-star flares tear naked plasma helices apart.',
  'star-lacks-convective-field': 'Star lacks a convective magnetic dynamo.',
  'naked-ancestors-viable': 'Old, quiet magnetic envelope sustains naked plasma helices.',
  'empty-shell-sinks-in-gravity': 'The light is too weak to hold an empty shell up, even with all it eats spent on pushing.',
  'no-carbon-quarry-world': 'No planet has enough atmospheric carbon dioxide or methane to grow new shells.',
  'shelled-astrophage-viable': 'Empty shells float on starlight and a carbon-rich quarry world orbits in reach.',
  'hunter-viable-on-quarry': 'Little nitrogen in the clouds of the carbon world: Taumoeba can live there.',
  'quarry-nitrogen-kills-hunter': 'Nitrogen in the clouds of the carbon world kills Taumoeba.',
};

export interface WhyThisStarReport {
  readonly stage: Stage;
  readonly summary: string;
  readonly hostReasons: readonly HostReason[];
  readonly explanations: readonly string[];
  readonly emptyShellLiftRatio: number;
  readonly ageGyr: number;
  readonly quietness01: number;
  readonly magneticDipoleG: number;
  readonly reachedByOutbreak: boolean;
  readonly originSeed: number | null;
  readonly stepsFromOrigin: number;
}

export function explainWhyThisStar(options: StarSpreadAsk): Result<WhyThisStarReport, SpreadFault> {
  const suitability = evaluateHostSuitability(options.host, options.how, DEFAULT_HUNTER_LETHAL_N2_BAR);
  const spread = spreadToStarAt(options);
  if (!spread.ok) return failed(spread.error);
  const face = assembleStarLifeFace({
    host: options.host,
    suitability,
    arrival: spread.value,
    moment: options.moment,
  });

  const explanations = suitability.reasons.map(code => REASON_ENGLISH[code]);
  if (suitability.imaginedEnabled && suitability.canHostShelledLife) {
    if (!face.origin) explanations.push('No outbreak has reached this star.');
    else if (face.origin.isHomeBalance) explanations.push('It began here: Taumoeba and Astrophage hold each other.');
    else explanations.push(`Reached ${face.ageYears.toFixed(1)} years ago, ${face.origin.stepsFromOrigin} stars from where it began.`);
  }

  const summary =
    !suitability.imaginedEnabled
      ? 'Off: imagined life is disabled.'
      : face.stage !== 'none'
        ? `Infected (${face.stage}, ${(100 * face.coverMean).toFixed(2)}% cover)`
        : face.ancestors.present
          ? `Uninfected by shelled Astrophage; holds ${face.ancestors.kinds.length} naked plasma ancestor kinds.`
          : 'No star life here.';

  return succeeded({
    stage: face.stage,
    summary,
    hostReasons: suitability.reasons,
    explanations,
    emptyShellLiftRatio: suitability.emptyShellLift,
    ageGyr: options.host.ageGyr,
    quietness01: options.host.quietness01,
    magneticDipoleG: options.host.magneticDipoleG,
    reachedByOutbreak: face.origin !== null,
    originSeed: face.origin?.originSeed ?? null,
    stepsFromOrigin: face.origin?.stepsFromOrigin ?? 0,
  });
}

export interface StarLifeRegisterField {
  readonly id: 'star-life.cover' | 'star-life.float-height' | 'star-life.quarry-crowd';
  readonly name: string;
  readonly group: 'Life';
  readonly target: 'star' | 'quarry-planet';
  readonly unit: string;
  readonly low: number;
  readonly high: number;
  read(direction: Vec3): number;
}

export function starLifeRegisterFields(
  face: StarLifeFace,
  starRadiusM: number,
  quarryWorldRadiusM?: number,
  clockDays = 0,
): readonly StarLifeRegisterField[] {
  if (!face.suitability.imaginedEnabled) return [];
  const fields: StarLifeRegisterField[] = [
    {
      id: 'star-life.cover',
      name: 'Astrophage cover',
      group: 'Life',
      target: 'star',
      unit: '% of surface',
      low: 0,
      high: 100,
      read: dir => 100 * face.coverAt(dir),
    },
    {
      id: 'star-life.float-height',
      name: 'Astrophage float height',
      group: 'Life',
      target: 'star',
      unit: 'km',
      low: 0,
      high: Math.round(0.012 * starRadiusM / 1000),
      read: dir => {
        const localCover = face.coverAt(dir);
        const fullness = 0.15 + 0.70 * localCover;
        return (face.hungerHeightRadii(fullness) - 1) * starRadiusM / 1000;
      },
    },
  ];

  if (face.sourceWorld && quarryWorldRadiusM && face.arc.outboundCellsPerS > 0) {
    const meanTau = crowdDepth({ out: face.arc.outboundCellsPerS }, quarryWorldRadiusM);
    fields.push({
      id: 'star-life.quarry-crowd',
      name: 'Quarry cloud Astrophage depth',
      group: 'Life',
      target: 'quarry-planet',
      unit: 'optical depth',
      low: 0,
      high: Math.max(0.01, Number((meanTau * 4).toPrecision(2))),
      read: dir => meanTau * crowdAt(dir, LAND, clockDays),
    });
  }
  return fields;
}
