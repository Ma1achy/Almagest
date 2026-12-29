import { add, scale } from '../../../core/math/vec';
import { FlatScene, Shape } from '../debug-picture/scene';
import { ease5, mix, vLen, vSub, type Vec3 } from '../../../makers/shared/motion/det';
import type { MotionFrame } from '../../../makers/shared/motion/gives';
import type { CompiledBody, EnvironmentSpec } from '../../../makers/shared/motion/record';
import { sampleWayPath, type MotionWay } from '../../../makers/shared/motion/way';
import type { MotionPose } from '../../simulate/motion/pose';

export const MOTION_COLOURS = {
  boneThick: 0xfff2f6ff,
  boneThin: 0xff8ab4f8,
  jointOk: 0xff5ad8a6,
  jointNearLimit: 0xffff9f40,
  footDown: 0xff3ee075,
  footSwing: 0xffffc947,
  footholdGoal: 0xffd977ff,
  targetLook: 0xff46f7c5,
  targetGrasp: 0xffff5577,
  targetLanding: 0xff60a5fa,
  path: 0xff7c8594,
  unreached: 0xff2020ff,
  com: 0xffffe066,
} as const;

export interface MotionDrawCounts {
  sticks: number;
  joints: number;
  footholds: number;
  targets: number;
  pathSegments: number;
}

export function drawMotionPose(
  out: FlatScene,
  frameIndex: number,
  pose: MotionPose,
  options: {
    way?: MotionWay;
    body?: CompiledBody;
    env?: EnvironmentSpec;
    moment?: bigint;
    metresPerUnit?: number;
    frame?: MotionFrame;
  } = {},
): MotionDrawCounts {
  const invUnit = 1 / Math.max(1e-9, options.metresPerUnit ?? 1);
  const frame = options.frame;
  const scalePt = ([x, y, z]: Vec3): [number, number, number] => {
    if (!frame) return [x * invUnit, y * invUnit, z * invUnit];
    const [east, north, up] = frame.axes;
    return scale(add(add(add(frame.originM, east, x), north, y), up, z), invUnit);
  };

  let sticks = 0;
  let joints = 0;
  let footholds = 0;
  let targets = 0;
  let pathSegments = 0;

  if (options.way && options.body && options.env && options.moment !== undefined) {
    const pts = sampleWayPath(options.way, options.body, options.env.gravityMps2, options.moment, 3.5, 19);
    const ground = options.env.groundHeightM ?? (() => 0);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      const pa = scalePt([a[0], a[1], ground(a[0], a[1]) + a[2] + 0.02]);
      const pb = scalePt([b[0], b[1], ground(b[0], b[1]) + b[2] + 0.02]);
      out.line(frameIndex, pa, pb, MOTION_COLOURS.path);
      pathSegments++;
    }
  }

  for (const j of pose.joints) {
    const a = scalePt(j.worldPosM);
    const b = scalePt(j.worldEndM);
    const stickColour = j.radiusM >= 0.06 ? MOTION_COLOURS.boneThick : MOTION_COLOURS.boneThin;
    out.line(frameIndex, a, b, stickColour);
    sticks++;

    if (j.parentIndex >= 0) {
      const parentJoint = pose.joints[j.parentIndex];
      if (parentJoint) {
        const pa = scalePt(parentJoint.worldPosM);
        const dist = vLen(vSub(a, pa));
        if (dist > 1e-5) {
          out.line(frameIndex, pa, a, MOTION_COLOURS.boneThin);
          sticks++;
        }
      }
    }

    const jointColour = j.limitMarginRad < 0.08 ? MOTION_COLOURS.jointNearLimit : MOTION_COLOURS.jointOk;
    out.mark(frameIndex, a[0], a[1], a[2], jointColour, 4, 2, Shape.disc);
    joints++;
  }

  const com = scalePt(pose.comWorldM);
  out.mark(frameIndex, com[0], com[1], com[2], MOTION_COLOURS.com, 5, 2, Shape.diamond);

  for (const f of pose.feet) {
    const cur = scalePt(f.solvedWorldPosM);
    if (f.down) {
      out.mark(frameIndex, cur[0], cur[1], cur[2], f.ikShortfallM > 1e-3 ? MOTION_COLOURS.unreached : MOTION_COLOURS.footDown, 6, 3, Shape.square);
      footholds++;
    } else {
      out.mark(frameIndex, cur[0], cur[1], cur[2], MOTION_COLOURS.footSwing, 5, 2, Shape.disc);
      const goal = scalePt(f.footholdToM);
      out.mark(frameIndex, goal[0], goal[1], goal[2], MOTION_COLOURS.footholdGoal, 5, 2, Shape.diamond);
      footholds += 2;
      let prev = scalePt(f.footholdFromM);
      for (let s = 1; s <= 4; s++) {
        const u = s / 4;
        const e = ease5(u);
        const lift = 0.08 * 16 * u * (1 - u) * u * (1 - u);
        const nxt = scalePt([
          mix(f.footholdFromM[0], f.footholdToM[0], e),
          mix(f.footholdFromM[1], f.footholdToM[1], e),
          mix(f.footholdFromM[2], f.footholdToM[2], e) + lift,
        ]);
        out.line(frameIndex, prev, nxt, MOTION_COLOURS.footholdGoal);
        prev = nxt;
      }
    }
  }

  for (const tg of pose.targets) {
    const p = scalePt(tg.worldPosM);
    const o = scalePt(tg.originWorldM);
    const colour = tg.role === 'look'
      ? MOTION_COLOURS.targetLook
      : tg.role === 'grasp'
        ? MOTION_COLOURS.targetGrasp
        : MOTION_COLOURS.targetLanding;
    out.mark(frameIndex, p[0], p[1], p[2], colour, 6, 3, Shape.cross);
    out.line(frameIndex, o, p, colour);
    targets++;
  }

  return { sticks, joints, footholds, targets, pathSegments };
}
