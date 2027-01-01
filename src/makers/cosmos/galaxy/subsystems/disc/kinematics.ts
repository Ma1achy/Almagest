import * as det from '../../../../../core/math/det';
import { sampleTable } from '../../physics/potential';
import { MYR_PER_KPC_PER_KMS } from '../../../../../core/physics/dynamics/units';
import type { GalaxyStructureContext } from '../disc-pattern';

/**
 * Roberts (1969) / Egusa et al. (2009) dynamical spiral density-wave kinematics at radius `r`:
 * - `deltaOmega`: Omega(r) - Omega_p (>0 inside corotation, <0 outside corotation)
 * - `shockGate`: M_perp^2 / (1 + M_perp^2) in [0, 1] (vanishes smoothly at corotation R_CR!)
 * - `dustPhaseRad`: +chi * sgn(deltaOmega) * delta_0 * shockGate (inner concave shock inside R_CR!)
 * - `driftPerUnitTime`: downstream angular drift in radians per 20 Myr for G1
 */
export function evalSpiralKinematics(
  ctx: GalaxyStructureContext,
  r: number,
): {
  omega: number;
  kappa: number;
  deltaOmega: number;
  shockGate: number;
  dustPhaseRad: number;
  driftPerUnitTime: number;
} {
  const t = ctx.potential?.table;
  const rSafe = t ? Math.max(0, r) * ctx.units.kpcPerUnit : Math.max(r, 0.06);
  const omega = t ? sampleTable(t, 'omega', rSafe) : 1.0 / det.hypot(rSafe, ctx.rCoreRot);
  const kappa = t ? sampleTable(t, 'kappa', rSafe)
    : omega * Math.sqrt(4 - 2 * det.whole((rSafe * omega), 2));
  const deltaOmega = omega - ctx.omegaPattern;
  const sinPitch = ctx.tanPitch / det.hypot(1.0, ctx.tanPitch);
  const csEff = t ? 10 : 0.046; // source: Cold ISM sound speed in km/s, normalized to v_flat = 1 in G0.
  const machPerp = (rSafe * Math.abs(deltaOmega) * sinPitch) / csEff;
  const shockGate = (machPerp * machPerp) / (1.0 + machPerp * machPerp);
  const mNorm = Math.max(ctx.params.arms * 0.5, 1.0);
  const sgn = deltaOmega >= 0 ? 1.0 : -1.0;
  const dustPhaseRad = ctx.winding * sgn * (0.165 / mNorm) * shockGate;
  return {
    omega,
    kappa,
    deltaOmega,
    shockGate,
    dustPhaseRad,
    driftPerUnitTime: -ctx.winding * deltaOmega * (t ? 20 / MYR_PER_KPC_PER_KMS : 1),
  };
}
