import { failed, succeeded, type Result } from '../../core/result';
import { steps, type Moment } from '../../universe/time/clock';
import type { Common } from '../../universe/common';
import { PHYSICS } from './constants';
import { course as courseOf, grown, infection, LAW, OWNERS, type Phase, type Stage } from './rules';
import { seenCoverFromDirection } from './growth/cover';
import { assembleStarLifeFace, starLifeFaceAt, type StarLifeFace } from './face';
import {
  DEFAULT_HUNTER_LETHAL_N2_BAR,
  evaluateHostSuitability,
  ruleStarOf,
  type HostReason,
  type StarHost,
} from './host';
import { evaluateStarLifeLevels } from './growth/levels';
import { evenly } from './growth/mat';
import { ASTROPHAGE_PARTICLE, particleCountsOf } from './flight/particles';
import { crowdAt, crowdDepth, LAND } from './flight/quarry';
import { spreadToStarAt, type PlacedHost, type SpreadFault, type StarSpreadAsk } from './growth/spread';
import { KEPT_ARC_FIELD, type Vec3 } from './growth/surface-noise';
import { traceWindSpiralStrand } from './growth/wind-spiral';
import { strands as strandsOf } from './flight/arc';
import { approvedArc, straightFlightS } from './flight/flown';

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

const EVERY = 20, FIELD_LINES = 6;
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
    const { arc } = face, yearDays = 2 * Math.PI * Math.sqrt(orbitM ** 3 / (PHYSICS.gravitationM3KgS2 * host.massKg)) / PHYSICS.dayS, straightS = straightFlightS(orbitM);
    const place = { field: KEPT_ARC_FIELD, radiusM: host.radiusM, seed: face.origin?.originSeed ?? 1, strands: Math.max(8, options.strandCount ?? 12), planet: angle, au: quarryWorld.orbitAu, planetM: quarryWorld.radiusM, yearDays };
    const line = approvedArc(place, arc.outboundCellsPerS, arc.inboundCellsPerS, arc.petrovaPowerOutW * straightS / Math.max(arc.flightDurationS, 1), arc.petrovaPowerBackW * straightS / Math.max(arc.flightBackS, 1));
    for (const outbound of [true, false]) for (const strand of strandsOf(line, outbound)) {
      radii(strand.W.filter((_, i) => i % EVERY === 0 || i === strand.W.length - 1), outbound ? 'outbound' : 'inbound', strand.share * (outbound ? arc.petrovaPowerOutW : arc.petrovaPowerBackW));
    }
    for (let s = 0; s < FIELD_LINES; s++) {
      const az = 2 * Math.PI * s / FIELD_LINES, polar = s % 2 === 0 ? 1 : -1;
      radii(traceWindSpiralStrand({
        starField: KEPT_ARC_FIELD, starRadiusM: host.radiusM, starRotationPeriodS: Math.max(host.rotationPeriodS, PHYSICS.dayS), windSpeedMps: SLOW_WIND_MPS, planetOrbitM: orbitM, planetAngleRad: angle,
        planetRadiusM: quarryWorld.radiusM, planetDipoleTesla: quarryWorld.magneticDipoleTesla ?? 0, startDirection: [0.28 * Math.cos(az), 0.28 * Math.sin(az), polar * 0.96],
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
  const star = ruleStarOf(options.host), landed = courseOf(star, 0, options.seed, -1, 0, options.seed, OWNERS);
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

const REASON_ENGLISH: Readonly<Record<HostReason, string>> = {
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

export type VerbFault =
  | SpreadFault
  | { readonly kind: 'unknown-action'; readonly action: string; readonly allowed: readonly string[] };

export interface StarLifeVerbAnswer {
  readonly action: 'inspect' | 'why' | 'timeline' | 'particle';
  readonly stage?: Stage;
  readonly coverMean?: number;
  readonly orbitalPlaneCover?: number;
  readonly polarCover?: number;
  readonly ageYears?: number;
  readonly lightShareLost?: number;
  readonly energy?: StarLifeFace['energy'];
  readonly population?: ReturnType<typeof particleCountsOf>;
  readonly levels?: ReturnType<typeof evaluateStarLifeLevels>;
  readonly why?: WhyThisStarReport;
  readonly timeline?: readonly TimelinePoint[];
  readonly particle?: typeof ASTROPHAGE_PARTICLE;
  readonly overlayCounts?: { readonly marks: number; readonly arcSegments: number };
}

export function starLifeOfStar(host: StarHost, how: Common): object {
  const can = evaluateHostSuitability(host, how);
  return {
    star: host.starId, canHaveIt: can.canHostShelledLife, canBeginHere: can.canOriginateShelledLife, why: can.reasons.map(code => REASON_ENGLISH[code]),
    carbonWorld: can.quarryWorld?.id ?? null, hunterLives: can.hunterSurvivesOnQuarry,
    ifOneCellHasLanded: can.canHostShelledLife ? buildStageTimeline({ host, seed: host.starSeed, isHomeBalance: false }) : [],
    arrival: 'Not in yet: whether an outbreak has reached this star',
  };
}

const ALLOWED_VERB_ACTIONS = ['inspect', 'why', 'timeline', 'particle'] as const;

// source: MCP & bare-engine data verb handler (ui/verbs.mjs & ui/agent/serve.ts contract).
export function runStarLifeVerb(request: {
  readonly action?: string;
  readonly galaxySeed: number;
  readonly starPositionPc: Vec3;
  readonly host: StarHost;
  readonly neighbours?: readonly PlacedHost[];
  readonly neighboursWithinPc?: number;
  readonly moment?: Moment;
  readonly yearsFromZero?: number;
  readonly how: Common;
}): Result<StarLifeVerbAnswer, VerbFault> {
  const action = request.action ?? 'inspect';
  if (action !== 'inspect' && action !== 'why' && action !== 'timeline' && action !== 'particle') {
    return failed({ kind: 'unknown-action', action, allowed: ALLOWED_VERB_ACTIONS });
  }
  if (action === 'particle') {
    return succeeded({ action: 'particle', particle: ASTROPHAGE_PARTICLE });
  }

  const moment =
    request.moment ??
    (request.yearsFromZero !== undefined ? steps(request.yearsFromZero * PHYSICS.julianYearS) : 0n);

  const { galaxySeed, starPositionPc, host, how, neighbours = [], neighboursWithinPc = 0 } = request;
  const ask: StarSpreadAsk = { galaxySeed, starPositionPc, host, neighbours, neighboursWithinPc, moment, how };
  const faceResult = starLifeFaceAt(ask);
  if (!faceResult.ok) return failed(faceResult.error);
  const face = faceResult.value;

  const whyResult = explainWhyThisStar(ask);
  if (!whyResult.ok) return failed(whyResult.error);

  if (action === 'why') {
    return succeeded({ action: 'why', stage: face.stage, why: whyResult.value });
  }

  if (action === 'timeline') {
    const timeline = face.suitability.imaginedEnabled
      ? buildStageTimeline({
          host: request.host,
          seed: face.origin?.originSeed ?? request.host.starSeed,
          isHomeBalance: face.origin?.isHomeBalance ?? false,
        })
      : [];
    return succeeded({ action: 'timeline', stage: face.stage, timeline });
  }

  const overlay = buildStarLifeDebugOverlay({ face, host: request.host });
  return succeeded({
    action: 'inspect',
    stage: face.stage,
    coverMean: face.coverMean,
    orbitalPlaneCover: face.orbitalPlaneCover,
    polarCover: face.polarCover,
    ageYears: face.ageYears,
    lightShareLost: face.lightShareLost,
    energy: face.energy,
    population: particleCountsOf(face, request.host.radiusM),
    levels: evaluateStarLifeLevels({
      face,
      starLuminosityW: request.host.luminosityW,
      starRadiusM: request.host.radiusM,
    }),
    why: whyResult.value,
    overlayCounts: {
      marks: overlay.coverMarks.length,
      arcSegments: overlay.arcSegments.length,
    },
  });
}
