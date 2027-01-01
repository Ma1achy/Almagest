import type { SpurVariation, GalaxyStructureContext } from '../disc-pattern';
import { evalSpiralKinematics } from './kinematics';
import { armEnvelope, spiralArmAngleAtR } from './arms';

export function spurCurve(ctx: GalaxyStructureContext, sp: SpurVariation) {
  const kin0 = sp.kinematics ?? evalSpiralKinematics(ctx, sp.r0);
  const dirSgn = Math.tanh(8 * kin0.deltaOmega / kin0.omega);
  const qShear = ctx.potential
    ? 2 - 0.5 * (kin0.kappa / kin0.omega) ** 2
    : (sp.r0 * sp.r0) / (sp.r0 * sp.r0 + ctx.rCoreRot * ctx.rCoreRot);
  const scaleL = sp.length / Math.max(sp.r0, 0.18);
  const invTanArm = 1.0 / Math.max(ctx.tanPitch, 0.12);
  const invTanLaunch = 1.0 / Math.max(sp.launchTanPitch, 0.35);
  return { dirSgn, scaleL, invTanLaunch, qShear, invTanArm, dust: kin0.dustPhaseRad };
}

function spurPolar(ctx: GalaxyStructureContext, sp: SpurVariation, curve: ReturnType<typeof spurCurve>,
  s: number, extraPhaseRad: number) {
  const { dirSgn, scaleL, invTanLaunch, qShear, invTanArm } = curve;
  const r = Math.max(0.12, sp.r0 + dirSgn * s * sp.length);
  const phiBase = (sp.launch ?? spiralArmAngleAtR(ctx, sp.armIdx, sp.r0)) + curve.dust + extraPhaseRad;

  const meander = ctx.hand * (0.022 * Math.sin(4.4 * s + sp.meanderPhase) * s) / Math.max(r, 0.25);
  const phi =
    phiBase +
    ctx.winding * dirSgn * scaleL * (s * invTanLaunch + 0.26 * sp.shearFactor * qShear * s * s * invTanArm) +
    meander;

  return { r, phi };
}

// source: Kim & Ostriker sheared feathers.
export function evalSpurPoint(
  ctx: GalaxyStructureContext,
  spurIdx: number,
  sFrac: number,
  extraPhaseRad = 0,
): { r: number; phi: number; x: number; y: number; tangentAngle: number } {
  const sp = ctx.spurs[spurIdx % Math.max(1, ctx.spurs.length)]!;
  const s = Math.min(Math.max(sFrac, 0.0), 1.0);
  const curve = spurCurve(ctx, sp);
  const { dirSgn, scaleL, invTanLaunch, qShear, invTanArm } = curve;
  const { r, phi } = spurPolar(ctx, sp, curve, s, extraPhaseRad);
  const drDs = dirSgn * sp.length;
  const dphiDs =
    ctx.winding * dirSgn * scaleL * (invTanLaunch + 0.52 * sp.shearFactor * qShear * s * invTanArm) +
    ctx.hand * (0.022 * (4.4 * Math.cos(4.4 * s + sp.meanderPhase) * s + Math.sin(4.4 * s + sp.meanderPhase))) /
      Math.max(r, 0.25);
  const tx = drDs * Math.cos(phi) - r * dphiDs * Math.sin(phi);
  const ty = drDs * Math.sin(phi) + r * dphiDs * Math.cos(phi);
  const tangentAngle = Math.atan2(ty, tx);
  return { r, phi, x: r * Math.cos(phi), y: r * Math.sin(phi), tangentAngle };
}

function spurWeight(delta: number, width: number, amplitude: number) {
  const d = (delta % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  return amplitude * Math.exp(-.5 * (d / (width * .52)) ** 2);
}

export function spurResponse(ctx: GalaxyStructureContext, r: number, phi: number, phaseOffsetRad: number,
  sigPhi: number, cache?: { phi: number; env: number }[]) {
  let spurBest = 0;
  for (let s = 0; s < ctx.spurs.length; s++) {
    const sp = ctx.spurs[s]!;
    const dr = Math.abs(r - sp.r0);
    if (r <= sp.r0 || dr >= sp.length) continue;
    const u = Math.min(Math.max((r - sp.r0) / Math.max(sp.length, 0.1), 0.0), 1.0);
    const pt = spurPolar(ctx, sp, sp.curve ?? spurCurve(ctx, sp), u, phaseOffsetRad);
    const env = sp.amp * Math.sin(u * Math.PI);
    if (cache) {
      cache.push({ phi: pt.phi, env });
      continue;
    }
    const resp = spurWeight(phi - pt.phi, sigPhi, env);
    if (resp > spurBest) spurBest = resp;
  }

  return spurBest;
}

export function ringSpurData(ctx: GalaxyStructureContext, r: number, phase: number) {
  const { innerGate, sigPhi } = armEnvelope(ctx, r);
  if (!ctx.armsEff || ctx.params.armStrength <= 1e-3 || innerGate <= 1e-3) return { cache: [], sigPhi, grand: 0, innerGate };
  const grand = ctx.wFlocc > 1e-3 ? 1 - .8 * ctx.wFlocc : 1;
  const cache: { phi: number; env: number }[] = [];
  spurResponse(ctx, r, 0, phase, sigPhi, cache);
  return { cache, sigPhi, grand, innerGate };
}

export function ringSpurs(ctx: GalaxyStructureContext, r: number, phase: number) {
  const { cache, sigPhi, grand, innerGate } = ringSpurData(ctx, r, phase);
  return (phi: number) => {
    let best = 0;
    for (const pt of cache) {
      best = Math.max(best, spurWeight(phi - pt.phi, sigPhi, pt.env));
    }
    return best * grand * innerGate;
  };
}
