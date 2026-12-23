/**
 * Population budgets of an isolated galaxy spec that more than one consumer needs: the component
 * emitter (`procedural.ts`) and the camera starfield must agree on how much light is resolved stars.
 */

import { smoothstep01, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import { galaxyInput, stellarBudget, youngParts } from '../physics/galaxy-model';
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
  // Stars of the last 126 Myr, formed at the rate the gas sets (H2 mass over
  // its depletion time), the rate behind the H alpha light too. Without a gas
  // model the reference mix gives their light. They leave their H II regions
  // after 5 Myr and their associations after about 30 (assumed).
  const parts = youngParts(), all = parts.reduce((t, y) => t + y.light, 0), gas = galaxyInput(p).phases;
  const total = gas ? gas.mH2 / gas.depletion * all / (p.intrinsicLum1e6LsunR * 1e6)
    : budget.recentLight + disc * .16 * Math.max(0, activity - budget.activity);
  const recent = p.scaffoldOnly ? 0 : Math.min(disc * .6, total || 0);
  const sites = smoothstep01(0, .05, activity);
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
  const ob = clusters ? sites * recent * parts[1]!.light / all : 0;
  const hii = p.enableHiiNebulae === false || p.scaffoldOnly ? 0 : sites * recent * parts[0]!.light / all;
  const gc = clusters ? disc * .0068 * Math.min(1.2, Math.max(0, p.gcSwarm ?? 0)) : 0;
  const agn = clusters ? disc * .052 * Math.min(1, Math.max(0, p.agnStrength ?? 0)) : 0;
  // The rest of them, drifted into the thin disc.
  const dispersed = Math.max(0, recent - ob - hii);
  const diffuse = 1 - resolved - ob - hii - gc - agn;
  return { ...budget, diffuse, field, dispersed, fieldAge, ob, hii, gc, agn, resolved };
}
