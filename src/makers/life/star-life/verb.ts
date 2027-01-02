import { failed, succeeded, type Result } from '../../../core/result';
import type { Common } from '../../../universe/common';
import { steps, type Moment } from '../../../universe/time/clock';
import { PHYSICS } from './constants';
import {
  REASON_ENGLISH,
  buildStageTimeline,
  buildStarLifeDebugOverlay,
  explainWhyThisStar,
  type TimelinePoint,
  type WhyThisStarReport,
} from './debug';
import { starLifeFaceAt, type StarLifeFace } from './face';
import { ASTROPHAGE_PARTICLE, particleCountsOf } from './flight/particles';
import { evaluateStarLifeLevels } from './growth/levels';
import type { PlacedHost, SpreadFault, StarSpreadAsk } from './growth/spread';
import type { Vec3 } from './growth/surface-noise';
import { evaluateHostSuitability, type StarHost } from './spread/host';
import type { Stage } from './rules';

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
    star: host.starId,
    canHaveIt: can.canHostShelledLife,
    canBeginHere: can.canOriginateShelledLife,
    why: can.reasons.map(code => REASON_ENGLISH[code]),
    carbonWorld: can.quarryWorld?.id ?? null,
    ...host.unrecordedAirWorlds?.length && { unavailableWorlds: host.unrecordedAirWorlds.map(id => ({ id, air: 'Not in yet: atmospheric composition' })) },
    hunterLives: can.hunterSurvivesOnQuarry,
    ifOneCellHasLanded: can.canHostShelledLife ? buildStageTimeline({ host, seed: host.starSeed, isHomeBalance: false }) : [],
    arrival: 'Not in yet: whether an outbreak has reached this star',
  };
}

const ALLOWED_VERB_ACTIONS = ['inspect', 'why', 'timeline', 'particle'] as const;

// source: MCP & bare-engine data verb handler (ui/verbs.mjs & ui/agent/serve.dev.ts contract).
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
