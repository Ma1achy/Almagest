import type { Params } from './params';

/**
 * `skyLit` (ADR 0132): the share of quads among galaxy-scale lenses that "Surprise me" draws. Lens
 * models (singular isothermal ellipsoids) predict quads:doubles ≈ 0.25–0.35, optical samples about
 * 1:3–1:4, and CLASS's radio sample, raised by magnification bias, 10 quads to 12 doubles: the
 * literature is unsettled, and 1:3 (a quarter quads) sits within it.
 */
export const LIT_QUAD_SHARE = 0.25;
/** the preset that names its configuration: a cross is a quad whatever the draw */
const ALWAYS_QUAD = 'Lens: Einstein cross (quasar)';

/**
 * A surprise's lens configuration from two draws: a quad (the source inside the caustic, a few
 * hundredths of θE from the centre, and the lens at least as flattened as 0.7) or a double (the
 * source 0.3–0.5 θE out, between the caustic and the cut). Nothing for a cluster, a non-lens or the
 * Einstein cross. The presets themselves keep their own configuration.
 */
export function quadOrDouble(
  name: string,
  P: Params,
  u1: number,
  u2: number,
): Partial<Pick<Params, 'lensSrc' | 'lensQ'>> {
  if (!P.lensOn || P.lensCluster || P.lensDouble || name === ALWAYS_QUAD) return {};
  if (u1 < LIT_QUAD_SHARE)
    return {
      lensSrc: Math.round((0.02 + 0.03 * u2) * 1000) / 1000,
      lensQ: Math.min(P.lensQ, 0.7),
    };
  return { lensSrc: Math.round((0.3 + 0.2 * u2) * 1000) / 1000 };
}
