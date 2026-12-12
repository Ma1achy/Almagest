/**
 * Population budgets of an isolated galaxy spec that more than one consumer needs: the component
 * emitter (`procedural.ts`) and the camera starfield must agree on how much light is resolved stars.
 */

import { smoothstep01, type GalaxyStructureContext } from '../subsystems/galaxy-field';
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
    : ctx.wEllip * (0.0065 + 0.035 * sfActivity) + (1.0 - ctx.wEllip) * discResolved;
}

/** Light the camera starfield samples as resolved stars for this spec. */
export function resolvedStarLumOf(params: ProceduralGalaxyParams, ctx: GalaxyStructureContext): number {
  return params.intrinsicLum1e6LsunR * resolvedStarFracOf(params, ctx);
}
