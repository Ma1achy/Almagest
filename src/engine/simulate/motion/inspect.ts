import { seconds, type Moment } from '../../../universe/time/clock';
import { PI, qToEulerZyx } from '../../../makers/shared/motion/det';
import type { CompiledBody, EnvironmentSpec } from '../../../makers/shared/motion/record';
import type { MotionWay } from '../../../makers/shared/motion/way';
import { poseBodyAt } from './pose';
import type { MotionCost, MotionLevel, PoseOptions, Unreached } from './reach';

export interface MotionInspection {
  bodyId: string;
  momentTicks: string;
  momentSeconds: number;
  level: MotionLevel;
  errorM: number;
  phase: number;
  strideStep: string;
  gait: {
    name: string;
    froude: number;
    speedMps: number;
    strideM: number;
    frequencyHz: number;
    duty: number;
  };
  rootPosM: [number, number, number];
  comWorldM: [number, number, number];
  joints: {
    id: string;
    worldPosM: [number, number, number];
    eulerDeg: [number, number, number];
    limitMarginDeg: number;
  }[];
  feet: {
    chainId: string;
    stepNumber: string;
    down: boolean;
    loadShare: number;
    solvedWorldPosM: [number, number, number];
    groundClearanceMm: number;
    ikShortfallMm: number;
  }[];
  targets: {
    key: string;
    role: string;
    worldPosM: [number, number, number];
  }[];
  unreached: readonly Unreached[];
  swingBoundsMm: {
    chainId: string;
    windowSteps: number;
    boundMm: number;
  }[];
  cost: MotionCost;
  reasons: readonly string[];
}

export function inspectMotionAt(
  body: CompiledBody,
  way: MotionWay,
  env: EnvironmentSpec,
  t: Moment,
  options: PoseOptions = {},
): MotionInspection {
  const pose = poseBodyAt(body, way, env, t, options);
  const radToDeg = 180 / PI;
  return {
    bodyId: pose.bodyId,
    momentTicks: String(t),
    momentSeconds: seconds(t),
    level: pose.level,
    errorM: pose.errorM,
    phase: pose.phase,
    strideStep: String(pose.strideStep),
    gait: {
      name: pose.gait.name,
      froude: pose.gait.froude,
      speedMps: pose.gait.speedMps,
      strideM: pose.gait.strideM,
      frequencyHz: pose.gait.frequencyHz,
      duty: pose.gait.duty,
    },
    rootPosM: pose.rootPosM,
    comWorldM: pose.comWorldM,
    joints: pose.joints.map(j => {
      const [rx, ry, rz] = qToEulerZyx(j.localRot);
      return {
        id: j.id,
        worldPosM: j.worldPosM,
        eulerDeg: [rx * radToDeg, ry * radToDeg, rz * radToDeg],
        limitMarginDeg: j.limitMarginRad * radToDeg,
      };
    }),
    feet: pose.feet.map(f => {
      const { soleRadiusM } = body.legs[f.legIndex]!;
      const groundHereM = env.groundHeightM ? env.groundHeightM(f.solvedWorldPosM[0], f.solvedWorldPosM[1]) : 0;
      return {
        chainId: f.chainId,
        stepNumber: String(f.stepNumber),
        down: f.down,
        loadShare: f.loadShare,
        solvedWorldPosM: f.solvedWorldPosM,
        groundClearanceMm: (f.solvedWorldPosM[2] - soleRadiusM - groundHereM) * 1000,
        ikShortfallMm: f.ikShortfallM * 1000,
      };
    }),
    targets: pose.targets.map(tg => ({ key: tg.key, role: tg.role, worldPosM: tg.worldPosM })),
    unreached: pose.unreached,
    swingBoundsMm: pose.swingBounds.map(b => ({ chainId: b.chainId, windowSteps: b.windowSteps, boundMm: b.boundM * 1000 })),
    cost: pose.cost,
    reasons: pose.reasons,
  };
}
