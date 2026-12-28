import { smoothstep01 } from '../../../../../core/math/smooth';
import type { ArmBranchVariation, SfComplexHub, GalaxyStructureContext } from '../disc-pattern';
import { barHook } from './bar';
import { spiralArmAngleAtR } from './arms';

export { barTipAngle } from './bar';

export function sampleSfComplexHub(ctx: GalaxyStructureContext, u01: number): SfComplexHub | null {
  const hubs = ctx.sfComplexes;
  return hubs[Math.min(hubs.length - 1, Math.floor(u01 * hubs.length))] ?? null;
}

export function evalArmBranchAngleAtR(
  ctx: GalaxyStructureContext,
  br: ArmBranchVariation,
  r: number,
  phaseShiftRad = 0,
): number {
  const phiFork = (br.forkPhase ?? spiralArmAngleAtR(ctx, br.parentArmIdx, br.rFork)) + phaseShiftRad;
  const u = Math.log(Math.max(r / Math.max(br.rFork, 0.15), 1.0));
  const wig = 0.045 * Math.sin(3.4 * u + br.wigglePhase) * smoothstep01(0.0, 0.22, u);
  return phiFork + ctx.winding * (u / Math.max(br.tanPitchBranch, 0.12) + wig);
}

// source: Swing amplification in flocculent discs such as NGC 4414.
export function evalFlocculentResponse(
  ctx: GalaxyStructureContext,
  r: number,
  phi: number,
  radialEdgeShift = 0.0,
): { fleece: number; tangentAngle: number } {
  const chi = ctx.winding;
  if (ctx.flocWavelets.length === 0 || r < 0.14 || r > 3.85) {
    return { fleece: 0, tangentAngle: phi + chi * (Math.PI * 0.5 - Math.atan(ctx.tanPitch)) };
  }
  let best = 0;
  let bestPitch = ctx.tanPitch;
  for (let i = 0; i < ctx.flocWavelets.length; i++) {
    const w = ctx.flocWavelets[i]!;
    if (Math.abs(r - w.r0) > w.sigR * 3.8) continue;
    let dPhi = ((phi - w.phi0) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (Math.abs(dPhi) > w.dPhiHalf * 2.6) continue;
    const rSpine = w.r0 * Math.exp(chi * dPhi * w.tanPitchLocal) + radialEdgeShift;
    const dr = (r - rSpine) / w.sigR;
    const da = dPhi / w.dPhiHalf;
    const val = w.amp * Math.exp(-0.5 * (dr * dr + da * da));
    if (val > best) {
      best = val;
      bestPitch = w.tanPitchLocal;
    }
  }
  return {
    fleece: Math.min(best, 1.0),
    tangentAngle: phi + chi * (Math.PI * 0.5 - Math.atan(bestPitch)),
  };
}

// source: TNG50 radial and vertical population gradients and inside-out kinetic AGN quenching.
export function evalTngStellarPopulation(
  ctx: GalaxyStructureContext,
  r: number,
  zAbs: number,
  armBoost: number,
  jitterU: number,
): [number, number, number] {
  const p = ctx.params;
  const qRad = p.quenchRadius ?? 0;
  const qAct = smoothstep01(0.0, 0.22, qRad);
  const rawSig = 1.0 / (1.0 + Math.exp(-(r - qRad) / 0.18));
  const quenchGate = 1.0 - qAct * (1.0 - rawSig);

  const zBase = 0.08 + 0.04 * smoothstep01(0.45, 0.85, p.bulge);
  const hThick = Math.max(p.thick, 0.02);
  const logZ = Math.min(
    Math.max(zBase - 0.11 * r - 0.65 * Math.min(zAbs / hThick, 1.2) + (jitterU - 0.5) * 0.16, -1.45),
    0.24,
  );

  const thickFrac = Math.min(zAbs / Math.max(hThick * 1.15, 0.025), 1.0);
  const baseAge = 9.51 - 0.105 * Math.min(r, 3.2) + 0.42 * thickFrac + (jitterU - 0.5) * 0.26;
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);
  const sfArm = Math.pow(Math.min(Math.max(armBoost, 0.0), 1.0), 0.72) * Math.pow(knotsCont, 0.65);
  const activeAge = baseAge - sfArm * (.76 + 0.40 * (1.0 - jitterU));
  const quenchedAge = Math.max(baseAge, 9.86 + 0.22 * (1.0 - quenchGate));
  const logAge = quenchedAge * (1.0 - quenchGate) + activeAge * quenchGate;

  return [Math.min(Math.max(logAge, 6.2), 10.12), logZ, quenchGate];
}

export function barDustSpine(ctx: GalaxyStructureContext, armSign: number, sFrac: number, bLen: number, aX2 = ctx.rings?.x2 ?? 0.17 * bLen): [number, number] {
    const chi = ctx.winding;
    const lx = armSign * bLen * (0.035 + 0.965 * sFrac);
    const leadInner =
      -chi *
      armSign *
      (aX2 * Math.pow(Math.max(1.0 - sFrac, 0.0), 2.15) +
        0.115 * bLen * sFrac * (1.0 - 0.34 * sFrac));
    const tipBlend = Math.pow(Math.min(Math.max((sFrac - 0.66) / 0.34, 0.0), 1.0), 2.1);
    const tipTarget = chi * armSign * (barHook(sFrac) + 0.082) * bLen;
    return [lx, leadInner * (1.0 - tipBlend) + tipTarget * tipBlend];
}
