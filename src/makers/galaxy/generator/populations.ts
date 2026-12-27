
import { smoothstep01, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { acceptedBudget as stellarBudget } from './budget';
import type { ProceduralGalaxyParams } from '../types';

export function sfActivityOf(params: ProceduralGalaxyParams): number {
  const mergerGasSf = smoothstep01(0.0, 0.45, params.mergerSep ?? 0) * Math.max(params.knots, 0.65);
  return params.scaffoldOnly
    ? 0.0
    : Math.min(
        1.0,
        Math.max(
          Math.max(params.knots, 0.0),
          (params.collisionalRing ?? 0) * 0.85,
          (params.ramPressure ?? 0) * 0.80,
          mergerGasSf,
        ),
      );
}

const OB_TOTAL = .22;

const brightTail = (activity: number) => .0012 + .0022 * activity;

export function resolvedStarFracOf(params: ProceduralGalaxyParams, ctx: GalaxyStructureContext): number {
  const nStarTotal = Math.max(0, Math.round(params.nStellar));
  const sfActivity = sfActivityOf(params);
  const useResolvedStars =
    params.enableCameraStars !== false && !params.scaffoldOnly && nStarTotal >= 1000;
  const discResolved = brightTail(sfActivity);
  return !useResolvedStars
    ? 0.0
    : (1 - stellarBudget(params).bulgeLight) * (ctx.wEllip * (0.0065 + 0.035 * sfActivity) + (1.0 - ctx.wEllip) * discResolved);
}

export function resolvedStarLumOf(params: ProceduralGalaxyParams, ctx: GalaxyStructureContext): number {
  return params.intrinsicLum1e6LsunR * resolvedStarFracOf(params, ctx);
}

export function stellarLight(p: ProceduralGalaxyParams, ctx: GalaxyStructureContext) {
  const budget = stellarBudget(p);
  const disc = 1 - budget.bulgeLight;
  const resolved = resolvedStarFracOf(p, ctx);
  const clusters = p.enableStarClusters !== false && !p.scaffoldOnly;
  const activity = sfActivityOf(p);
  // Use 5 Myr of overlap in a 20 Myr cloud cycle (Kim et al. 2022)
  // as a fiducial duty cycle, rising towards continuous bursts.
  const burst = Math.max(p.gasFraction ?? 0, p.clumpVdi ?? 0, p.collisionalRing ?? 0);
  const duty = .25 + .75 * Math.min(1, Math.max(0, burst));
  const recent = duty * Math.min(disc * .32, budget.recentLight + disc * .16 * Math.max(0, activity - budget.activity));
  const trapped = smoothstep01(.1, .9, p.bar) * (1 - ctx.wEllip);
  const fieldDisc = Math.min(.21, .032 + (.155 - .055 * trapped) * activity ** .85 + .022 * (1 - p.bulge));
  const field = p.scaffoldOnly ? 0 : disc * (1 - ctx.wEllip) *
    (fieldDisc - (resolved > 0 ? brightTail(activity) : 0));
  const fieldAge = 9.9 * ctx.wEllip + (1 - ctx.wEllip) * (9.45 - .65 * activity);
  const ob = clusters ? OB_TOTAL * recent : 0;
  const hii = p.enableHiiNebulae === false || p.scaffoldOnly ? 0 : .16 * recent;
  const gc = clusters ? disc * .0068 * Math.min(1.2, Math.max(0, p.gcSwarm ?? 0)) : 0;
  const agn = clusters ? disc * .052 * Math.min(1, Math.max(0, p.agnStrength ?? 0)) : 0;
  const diffuse = 1 - resolved - ob - hii - gc - agn;
  return { ...budget, diffuse, field, dispersed: 0, fieldAge, ob, hii, gc, agn, resolved };
}
