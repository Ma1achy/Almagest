import { params as p } from '../../data/params';
import type { GalaxyPotential } from '../../potential';
import { MYR_PER_KPC_PER_KMS } from '../../../../../../core/physics/dynamics/units';
import { armResponse } from '../flow/arms/response';
import { armState } from '../flow/arms/state';
import { type GasProfiles } from '../profiles';
import { evalSpiralKinematics, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import { bins, turn } from './azimuth';

export function spiralRing(ctx: GalaxyStructureContext, m: GalaxyPotential, g: GasProfiles, r: number, winding: number) {
  const sceneR = r / m.kpcPerUnit, arms = Math.max(1, ctx.armsEff);
  const sin = ctx.tanPitch / Math.hypot(1, ctx.tanPitch);
  const omega = m.sample('omega', r), pattern = m.sample('omega', ctx.rCorotation * m.kpcPerUnit);
  const mach = r * (omega - pattern) * sin / p.cEff;
  const limit = p.qsUnbarredMax + ctx.wBar * (p.qsBase + p.qsSlope - p.qsUnbarredMax);
  const qs = Math.min(limit, p.qsBase + p.qsSlope * ctx.params.armStrength);
  const response = armResponse(mach, qs, m.sample('gamma', r), sin, turn * r * omega * sin / (arms * p.cEff), arms);
  const phase = evalSpiralKinematics(ctx, sceneR).dustPhaseRad;
  const drift = winding * (omega - pattern) * p.lifetime / MYR_PER_KPC_PER_KMS;
  const activity = ctx.armsEff ? Math.max(0, Math.min(1, ctx.params.armStrength)) * (1 - ctx.wFlocc) : 0;
  const ring = Math.max(.1, ctx.params.ringR);
  const oval = .12 * ctx.wBar;
  const barGate = 1 - ctx.wBar * (1 - smoothstep01(ctx.params.barLen, ctx.params.barLen + p.barTransition, sceneR));
  const local = { ...ctx, flocWavelets: ctx.flocWavelets.filter(w => Math.abs(sceneR - w.r0) <= 3.8 * w.sigR) };
  const centres = ctx.arms.map((_, k) => spiralArmAngleAtR(ctx, k, sceneR, phase)), states = ctx.arms.map((_, k) => armState(ctx, k, r));
  const compression = mach * mach / (1 + mach * mach);
  // MW two-phase arm cycle (Kim, Kim & Ostriker 2008, arXiv:0804.0139
  // §6, SU2). In steady flow 14% residence time puts 14% of the
  // atomic mass in the cold front, occupying 1% of the arm spacing.
  const capture = g.ring ? .14 * smoothstep01(0, .05, activity * barGate * qs)
    * smoothstep01(1, 2, Math.abs(mach) * p.cEff / .8) : 0;
  const direction = winding * Math.sign(mach) * arms * bins / turn;
  return { sceneR, arms, sin, response, phase, drift, activity, ring, oval, barGate, local, centres, states, compression, capture, direction };
}
