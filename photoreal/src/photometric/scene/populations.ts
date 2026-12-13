/**
 * Population budgets of an isolated galaxy spec that more than one consumer needs: the component
 * emitter (`procedural.ts`) and the camera starfield must agree on how much light is resolved stars.
 */

import { smoothstep01, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { stellarBudget } from '../physics/galaxy-model';
import type { ProceduralGalaxyParams } from '../types';

/** Star-formation activity of an isolated galaxy spec. */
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

/**
 * Smooth C1 age-consistent resolved-star luminosity share (zero bulge > 0.78 or 0.35*(1-bulge)
 * deadzone!): old quenched ellipticals top out at L_TRGB = 1.8e3 L_sun (~0.65%), star-forming
 * spirals reach ~20.5%.
 */
export function resolvedStarFracOf(params: ProceduralGalaxyParams, ctx: GalaxyStructureContext): number {
  const nStarTotal = Math.max(0, Math.round(params.nStellar));
  const sfActivity = sfActivityOf(params);
  const useResolvedStars =
    params.enableCameraStars !== false && !params.scaffoldOnly && nStarTotal >= 1000;
  const discResolved = Math.min(0.21, 0.032 + 0.155 * Math.pow(sfActivity, 0.85) + 0.022 * (1.0 - params.bulge));
  return !useResolvedStars
    ? 0.0
    : (1 - stellarBudget(params).bulgeLight) * (ctx.wEllip * (0.0065 + 0.035 * sfActivity) + (1.0 - ctx.wEllip) * discResolved);
}

/** Light the camera starfield samples as resolved stars for this spec. */
export function resolvedStarLumOf(params: ProceduralGalaxyParams, ctx: GalaxyStructureContext): number {
  return params.intrinsicLum1e6LsunR * resolvedStarFracOf(params, ctx);
}

// The r-band input includes the nebular and nuclear contributions. Debit the
// non-bulge account only. Switching off a representation leaves its light in
// the diffuse population. No module can rescale the spheroid or another pool.
export function stellarLight(p: ProceduralGalaxyParams, ctx: GalaxyStructureContext) {
  const budget = stellarBudget(p);
  const disc = 1 - budget.bulgeLight;
  const resolved = resolvedStarFracOf(p, ctx);
  const clusters = p.enableStarClusters !== false && !p.scaffoldOnly;
  const activity = sfActivityOf(p);
  const recent = Math.min(disc * .32, budget.recentLight + disc * .16 * Math.max(0, activity - budget.activity));
  const ob = clusters ? .51 * recent : 0;
  const hii = p.enableHiiNebulae === false || p.scaffoldOnly ? 0 : .16 * recent;
  const gc = clusters ? disc * .0068 * Math.min(1.2, Math.max(0, p.gcSwarm ?? 0)) : 0;
  const agn = clusters ? disc * .052 * Math.min(1, Math.max(0, p.agnStrength ?? 0)) : 0;
  const diffuse = 1 - resolved - ob - hii - gc - agn;
  return { ...budget, diffuse, ob, hii, gc, agn, resolved };
}
