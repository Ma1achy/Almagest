import * as det from '../../../../../core/math/det';
import { risingRamp as smoothstep01 } from '../../../../../core/math/smooth';
import type { GalaxyStructureContext } from '../disc-pattern';
import { bentAt } from '../../physics/gas/flow/uneven';
import { barTipRadius, barTipAngle, barWindingCpu } from './bar';

export function spiralArmAngleAtR(
  ctx: GalaxyStructureContext,
  armK: number,
  r: number,
  phaseShiftRad = 0,
): number {
  const av = ctx.arms[armK % ctx.arms.length]!;
  const r0 = barTipRadius(ctx);
  const u = det.log(Math.max(r, .08 + ctx.wBar * (r0 - .08)) / r0);
  const pitch = Math.max(ctx.tanPitch * av.pitchMult, .075);
  const base = ctx.wBar ? barWindingCpu(det.atan(pitch), Math.max(0,u), ctx.wBar) +
    Math.min(0,u) / pitch : u / pitch;
  const x = det.log(Math.max(.12, r));
  const ramp = 1 - ctx.wBar + ctx.wBar * smoothstep01(r0, r0 + .55, r);
  const t = ctx.params.stellarTimeMyr ?? 0;
  const spacing = Math.min(1, 2 / Math.max(1, ctx.params.arms));
  const phase = spacing * smoothstep01(.9, 1.5, r) * av.wave * (.46 * det.sin(5.3 * x + av.beat) +
    .18 * det.sin(10.2 * x + 2.3 * av.wigglePhase - .017 * t));
  const d = Math.max(0, u - .075);
  const shear = smoothstep01(.55, .92, ctx.params.bar) * 2.35 * d * d / (.23 + d);
  const tip = barTipAngle(ctx, armK);
  const lop = ctx.params.lopsidedM1 ?? 0;
  const drift = lop ? .85 * lop * det.cos(tip - ctx.hand * .6) * smoothstep01(0, .72, u) : 0;
  return tip + phaseShiftRad + ctx.winding *
    (base + shear + ramp * (av.phase + phase - .016 * t) + drift + bentAt(av.bent, u));

}

export function armEnvelope(ctx: GalaxyStructureContext, r: number) {
  const rInnerCut = 0.16 + ctx.wBar * (Math.max(ctx.params.barLen, 0.25) * 0.90 - 0.16);
  const rFull = 0.38 + ctx.wBar * (barTipRadius(ctx) + 0.14 - 0.38);
  const innerGate = smoothstep01(rInnerCut, rFull, r);
  const m = Math.min(ctx.params.arms, ctx.armsEff);
  const radialFlare = det.pow(Math.min(Math.max(r, 0.32), 3.1), 0.45);
  const sigPhi = Math.max(((0.15 + 0.42 * ctx.params.armWidth) * radialFlare) / Math.max(m * 0.5, 1), 0.045);

  return { innerGate, sigPhi };
}
