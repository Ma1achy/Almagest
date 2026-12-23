/**
 * Population budgets of an isolated galaxy spec that more than one consumer needs: the component
 * emitter (`procedural.ts`) and the camera starfield must agree on how much light is resolved stars.
 */

import { smoothstep01, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { stellarBudget } from '../physics/galaxy-model';
import { COMPACT, discShares, starAges } from '../physics/star-ages';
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

// The compact phase occupies a small part of the 126 Myr reference
// population. The remaining light belongs to dispersed disc stars.
const OB_TOTAL = .22;

// At PHANGS resolution only the brightest giants and supergiants
// are separate peaks. Partition the field light before normalising the LF.
const brightTail = (activity: number) => .0012 + .0022 * activity;

// Reserve only the bright tail for point tracers. Unresolved stars stay
// in the continuous SSP even when camera refinement is enabled.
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
  const ages = p.scaffoldOnly ? undefined : starAges(p);
  if (ages) {
    // Every part is given. Glowing gas and its clusters get the light under 10 Myr;
    // clusters keep what has not yet drifted off.
    const { young, drifting } = discShares(ages), first = ages.layers[0].share;
    const hii = p.enableHiiNebulae === false ? 0 : .3 * first, ob = clusters ? COMPACT * (young - hii) : 0, loose = young - hii - ob;
    const field = Math.max(0, drifting - resolved), fieldAge = ages.layers[2].logAge;
    const gc = clusters ? disc * .0068 * Math.min(1.2, Math.max(0, p.gcSwarm ?? 0)) : 0;
    const agn = clusters ? disc * .052 * Math.min(1, Math.max(0, p.agnStrength ?? 0)) : 0;
    return { ...budget, diffuse: 1 - resolved - ob - hii - gc - agn, field, fieldAge, loose, ob, hii, gc, agn, resolved, ages };
  }
  // Only a fraction of the recent population is still in active sites.
  // Use 5 Myr of overlap in a 20 Myr cloud cycle (Kim et al. 2022)
  // as a fiducial duty cycle, rising towards continuous bursts.
  const burst = Math.max(p.gasFraction ?? 0, p.clumpVdi ?? 0, p.collisionalRing ?? 0);
  const duty = .25 + .75 * Math.min(1, Math.max(0, burst));
  const recent = duty * Math.min(disc * .32, budget.recentLight + disc * .16 * Math.max(0, activity - budget.activity));
  // The camera samples just the bright tail of the field population.
  // Its unresolved members retain the same effective spectrum in the disc.
  // Bar shear reduces the share of recently dispersed stars. Return
  // the light to the mass-bearing population before splitting the LF.
  const trapped = smoothstep01(.1, .9, p.bar) * (1 - ctx.wEllip);
  const fieldDisc = Math.min(.21, .032 + (.155 - .055 * trapped) * activity ** .85 + .022 * (1 - p.bulge));
  const field = p.scaffoldOnly ? 0 : disc * (1 - ctx.wEllip) *
    (fieldDisc - (resolved > 0 ? brightTail(activity) : 0));
  const fieldAge = 9.9 * ctx.wEllip + (1 - ctx.wEllip) * (9.45 - .65 * activity);
  // Live associations retain their birth clock.
  const ob = clusters ? OB_TOTAL * recent : 0;
  const hii = p.enableHiiNebulae === false || p.scaffoldOnly ? 0 : .16 * recent;
  const gc = clusters ? disc * .0068 * Math.min(1.2, Math.max(0, p.gcSwarm ?? 0)) : 0;
  const agn = clusters ? disc * .052 * Math.min(1, Math.max(0, p.agnStrength ?? 0)) : 0;
  const diffuse = 1 - resolved - ob - hii - gc - agn;
  return { ...budget, diffuse, field, fieldAge, loose: 0, ob, hii, gc, agn, resolved, ages: undefined };
}
