
import { smoothstep01, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { galaxyInput, historyOf, MIDDLE, stellarBudget, youngParts } from '../../physics/galaxy-model';
import type { ProceduralGalaxyParams } from '../../types';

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

export const brightTail = (activity: number) => .0012 + .0022 * activity;

export function resolvedStarFracOf(params: ProceduralGalaxyParams, ctx: GalaxyStructureContext, budget: (p: ProceduralGalaxyParams) => {bulgeLight: number} = stellarBudget): number {
  const nStarTotal = Math.max(0, Math.round(params.nStellar));
  const sfActivity = sfActivityOf(params);
  const useResolvedStars =
    params.enableCameraStars !== false && !params.scaffoldOnly && nStarTotal >= 1000;
  const discResolved = brightTail(sfActivity);
  return !useResolvedStars
    ? 0.0
    : (1 - budget(params).bulgeLight) * (ctx.wEllip * (0.0065 + 0.035 * sfActivity) + (1.0 - ctx.wEllip) * discResolved);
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
  const gas = galaxyInput(p).phases, births = gas ? historyOf(p).births : [1, 1, 1];
  const parts = youngParts(births), all = parts.reduce((t, y) => t + y.light, 0);
  const total = gas ? gas.mH2 / gas.depletion * all / (p.intrinsicLum1e6LsunR * 1e6)
    : budget.recentLight + disc * .16 * Math.max(0, activity - budget.activity);
  const recent = p.scaffoldOnly ? 0 : Math.min(disc * .6, total || 0);
  const sites = smoothstep01(0, .05, activity);
  const field = p.scaffoldOnly ? 0 : Math.max(0, Math.min(disc * .8 - recent, recent * births[2]! * MIDDLE.light / all) - (resolved > 0 ? disc * (1 - ctx.wEllip) * brightTail(activity) : 0));
  const fieldAge = 9.9 * ctx.wEllip + (1 - ctx.wEllip) * (9.45 - .65 * activity);
  const ob = clusters ? sites * recent * parts[1]!.light / all : 0;
  const hii = p.enableHiiNebulae === false || p.scaffoldOnly ? 0 : sites * recent * parts[0]!.light / all;
  const gc = clusters ? disc * .0068 * Math.min(1.2, Math.max(0, p.gcSwarm ?? 0)) : 0;
  const agn = clusters ? disc * .052 * Math.min(1, Math.max(0, p.agnStrength ?? 0)) : 0;
  const dispersed = Math.max(0, recent - ob - hii);
  const diffuse = 1 - resolved - ob - hii - gc - agn;
  return { ...budget, diffuse, field, dispersed, fieldAge, ob, hii, gc, agn, resolved };
}
