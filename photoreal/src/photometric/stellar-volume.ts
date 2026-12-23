import { ciottiSersicBn } from './subsystems/diffuse-stellar';
import { BAR_Q } from './physics/stellar-bar';
import { middleDepth, shapeOf, steadyBirths } from './physics/stellar-ages';
import { evalSpiralKinematics, spiralArmAngleAtR, type GalaxyStructureContext } from './subsystems/galaxy-field';

// DustClip ends with five header vectors, 256 arm rows, two halo vectors and
// the light near stars leave to the field (subsystems/near-groups.ts; none by default).
export const NEAR_ROWS = 16;
export const STELLAR_PATTERN_FLOATS = 20 + 256 * 12 + 8 + 4 * NEAR_ROWS;

/** Normalize the Prugniel-Simien deprojection in units of the half-light radius. */
export function spheroidFit(index: number) {
  const bn = ciottiSersicBn(index);
  const slope = 1 - .6097 / index + .05463 / (index * index);
  // Integrate 4πr²ρ(r) dr in log radius to include the central cusp.
  let integral = 0;
  for (let i = 0; i < 512; i++) {
    const logR = (i + .5) / 24 - 13;
    integral += Math.exp(logR * (3 - slope) - bn * Math.exp(logR / index));
  }
  return [bn, slope, 24 / (4 * Math.PI * integral)] as const;
}

/**
 * Depth of the old stars' arms (stellar-field.wgsl arms). Their arm to
 * interarm light at 2 um is 1.32 in the Milky Way (Drimmel & Spergel 2001),
 * whose arm strength here is .62, and 1.8-3 in M51 (Rix & Rieke 1993), as
 * strong as arms get: 2.4 at strength 1. The power law between them is assumed.
 * Flocculent arms are gas and young stars, so little of it is left there.
 */
export function armDepth(strength: number, flocculent: number) {
  return .37 * Math.max(0, Math.min(1, strength)) ** 2.5 * (1 - .9 * flocculent);
}

export function stellarPattern(ctx?: GalaxyStructureContext) {
  const table = new Float32Array(STELLAR_PATTERN_FLOATS);
  if (!ctx) {
    // Catalogue-only inputs have world positions but no host model.
    table[19] = 1;
    return table;
  }
  const p = ctx.params;
  const n = Math.min(8, Math.max(0, p.arms));
  const index = Math.min(8, Math.max(.7, p.sersicN));
  table.set([
    Math.cos(ctx.barAngleRad), Math.sin(ctx.barAngleRad), p.barLen, p.barLen * Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q)),
    p.bulgeSize * (1 + .45 * ctx.wEllip), p.bulgeFlat, index, p.bpPseudobulge ?? 0,
    n, 0, p.armWidth, p.thick,
    ctx.wBar, p.seed % 1024, p.warpStrength ?? 0, (p.warpAngleDeg ?? 0) * Math.PI / 180,
    ...spheroidFit(index), Number(!!ctx.placedPopulations),
  ]);
  // Match the extended stellar envelope used by the heating quadrature.
  const f = Math.min(1, Math.max(0, (p.gcSwarm ?? 0) / .65));
  const icl = f*f*(3-2*f);
  const haloN = 1.6 + .8*icl;
  table.set([1.75 + .9*icl, Math.max(p.bulgeFlat*.95, .52), haloN, .25,
    ...spheroidFit(haloN), 0], 20 + 256 * 12);
  // Each row: eight unwrapped arm phases (interpolated before taking the angular distance), then for the stars over and
  // under 1 Gyr their light over exp(-r / SCENE_RD), and the depth of their arms (physics/stellar-ages.ts).
  const ages = steadyBirths(ctx), old = shapeOf(ages, 3), middle = shapeOf(ages, 2), depth = p.scaffoldOnly ? 0 : armDepth(p.armStrength, ctx.wFlocc);
  for (let i = 0; i < 256; i++) {
    const r = i / 64;
    const j = 20 + 12 * i;
    for (let a = 0; a < n; a++) table[j + a] = spiralArmAngleAtR(ctx, a, r);
    const kin = evalSpiralKinematics(ctx, Math.max(.01, r));
    table.set([old[i]!, middle[i]!, depth, middleDepth(depth, n, ctx.tanPitch, kin.kappa / kin.omega)], j + 8);
  }
  return table;
}
