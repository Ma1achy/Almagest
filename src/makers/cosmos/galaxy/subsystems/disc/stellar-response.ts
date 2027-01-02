import * as det from '../../../../../core/math/det';
import { risingRamp as smoothstep01 } from '../../../../../core/math/smooth';
import { evalArmBranchAngleAtR, evalFlocculentResponse } from './features';
import { spurResponse } from './spurs';
import type { GalaxyStructureContext } from '../disc-pattern';
import { barTipRadius } from './bar';
import { armEnvelope, spiralArmAngleAtR } from './arms';

export function evalSpiralResponse(
  ctx: GalaxyStructureContext,
  r: number,
  phi: number,
  phaseOffsetRad = 0,
  residuals?: number[],
): { ridge: number; spurRidge: number; nearestArm: number; tangentAngle: number } {
  if (residuals) residuals.length = 0;
  const chi = ctx.winding;
  if (ctx.armsEff <= 0 || ctx.params.armStrength <= 1e-3) {
    return { ridge: 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + chi * Math.PI * 0.5 };
  }
  const { innerGate, sigPhi } = armEnvelope(ctx, r);
  if (innerGate <= 1e-3) {
    return { ridge: 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + chi * Math.PI * 0.5 };
  }
  const m = Math.min(ctx.params.arms, ctx.armsEff);

  let bestRidge = 0;
  let bestArm = 0;
  for (let k = 0; k < m; k++) {
    const av = ctx.arms[k]!;
    const phiArm = spiralArmAngleAtR(ctx, k, r, phaseOffsetRad);
    let dPhi = ((phi - phiArm) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (residuals) residuals[k] = dPhi;
    if (dPhi * chi > 0) dPhi *= 1.42;
    const outerGate = det.exp(-Math.max(r - av.rMax, 0) * 1.4);
    const segMod = 1 + (.23 + .43 * smoothstep01(.95, 1.6, r)) * det.sin(4.6 * det.log(Math.max(r, .18)) + av.beat);
    const resp = av.amp * segMod * outerGate * det.exp(-0.5 * det.whole((dPhi / sigPhi), 2));
    if (resp > bestRidge) {
      bestRidge = resp;
      bestArm = k;
    }
  }
  for (let b = 0; b < ctx.armBranches.length; b++) {
    const br = ctx.armBranches[b]!;
    if (r <= br.rFork || r > br.rMax + 0.38) continue;
    const phiBr = evalArmBranchAngleAtR(ctx, br, r, phaseOffsetRad);
    let dPhi = ((phi - phiBr) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (dPhi * chi > 0) dPhi *= 1.35;
    const forkEnv = smoothstep01(br.rFork, br.rFork + 0.22, r) * det.exp(-Math.max(r - br.rMax, 0) * 1.7);
    const resp = br.amp * forkEnv * det.exp(-0.5 * det.whole((dPhi / (sigPhi * 0.78)), 2));
    if (resp > bestRidge) {
      bestRidge = resp;
      bestArm = br.parentArmIdx;
    }
  }

  const spurBest = spurResponse(ctx, r, phi, phaseOffsetRad, sigPhi);

  let grandScale = 1.0;
  let floccAdd = 0.0;
  let floccTan = 0.0;
  if (ctx.wFlocc > 1e-3) {
    grandScale = 1.0 - 0.80 * ctx.wFlocc;
    const fl = evalFlocculentResponse(ctx, r, phi, phaseOffsetRad * -0.18 * chi);
    floccAdd = ctx.wFlocc * fl.fleece;
    floccTan = fl.tangentAngle;
  }

  let pitchLocal = det.atan(ctx.tanPitch * (ctx.arms[bestArm]?.pitchMult ?? 1));
  if (ctx.wBar > 1e-3) {
    const r0 = barTipRadius(ctx);
    const u = Math.min(Math.max(det.log(Math.max(r, r0) / r0), 0.0), 0.5);
    const pBar = (1.0 - 0.5 * ctx.wBar) * pitchLocal + ctx.wBar * pitchLocal * u;
    pitchLocal = pBar;
  }
  const grandTan = phi + chi * (Math.PI * 0.5 - pitchLocal);
  const tangentAngle = grandTan + ctx.wFlocc * (floccTan - grandTan);

  return {
    ridge: Math.min(bestRidge * grandScale + floccAdd, 1.0) * innerGate,
    spurRidge: spurBest * grandScale * innerGate,
    nearestArm: bestArm,
    tangentAngle,
  };
}
