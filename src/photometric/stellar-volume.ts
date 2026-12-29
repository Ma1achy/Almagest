import { acceptedMark, isAccepted, type Generator } from './generator';
import { SCENE_RD } from './physics/units';
import { layerReach } from './physics/stellar-layers';
import { ciottiSersicBn } from './subsystems/diffuse-stellar';
import { BAR_Q } from './physics/stellar-bar';
import { middleDepth, lightByAge, shapeOf } from './physics/stellar-ages';
import { evalSpiralKinematics, spiralArmAngleAtR, type GalaxyStructureContext } from './subsystems/galaxy-field';

// DustClip ends with five header vectors, 256 arm rows, two halo vectors and
// the light near stars leave to the field (subsystems/near-groups.ts; none by default, 1 / their reach in slot 15).
export const NEAR_ROWS = 16;
/** Half-size of the star map over the starlight's: a disc's light ends well inside (stellar-field.wgsl star_span). The accepted look keeps the whole. */
export const starSpan = (p?: { generator?: Generator }) => p && !isAccepted(p) ? .6 : 1;
export const STELLAR_PATTERN_FLOATS = 20 + 256 * 12 + 8 + 4 * NEAR_ROWS;

/**
 * Normalize the Prugniel-Simien deprojection in units of the half-light radius.
 * The profile has no edge of its own, but the volume it is drawn in does: with
 * an `edge` the density there is subtracted (a lowered model, as a tidal limit
 * leaves), so the light fades to zero at the edge and still integrates to one.
 * Returns b_n, inner slope, normalization and the subtracted (normalized) density.
 */
export function spheroidFit(index: number, edge = Infinity) {
  const bn = ciottiSersicBn(index);
  const slope = 1 - .6097 / index + .05463 / (index * index);
  const shape = (logR: number) => Math.exp(-slope * logR - bn * Math.exp(logR / index));
  const top = Math.min(Math.log(edge), 512 / 24 - 13);
  const floor = Number.isFinite(edge) ? shape(Math.log(edge)) : 0;
  // Integrate 4πr²ρ(r) dr in log radius to include the central cusp.
  const step = (top + 13) / 512;
  let integral = 0;
  for (let i = 0; i < 512; i++) {
    const logR = (i + .5) * step - 13;
    integral += Math.exp(3 * logR) * (shape(logR) - floor);
  }
  const norm = 1 / (4 * Math.PI * integral * step);
  return [bn, slope, norm, floor * norm] as const;
}

/**
 * Depth of the old stars' arms (stellar-field.wgsl arms). Their arm to
 * interarm light at 2 um is 1.32 in the Milky Way (Drimmel & Spergel 2001),
 * whose arm strength here is .62, and 1.8-3 in M51 (Rix & Rieke 1993), as
 * strong as arms get: 3 at strength 1, and 1.9 at .84 (samples have .81 +- .3 mag in I, search extract). The power law between them is assumed.
 * Flocculent arms are gas and young stars, so little of it is left there.
 */
export function armDepth(strength: number, flocculent: number) {
  return .463 * Math.max(0, Math.min(1, strength)) ** 3 * (1 - .9 * flocculent);
}

/** `radius` (galaxy units): in-plane radius of the ellipsoid the starlight is drawn in (DustClip cfg.w, march star_bound). */
export function stellarPattern(ctx?: GalaxyStructureContext, radius = Infinity) {
  const table = new Float32Array(STELLAR_PATTERN_FLOATS);
  if (!ctx) {
    // Catalogue-only inputs have world positions but no host model.
    table[19] = 1;
    return table;
  }
  const p = ctx.params;
  const n = Math.min(8, Math.max(0, p.arms));
  const index = Math.min(8, Math.max(.7, p.sersicN));
  // Edge of a spheroid (half-light radii) that just touches the bound.
  const edge = (re: number, flat: number) => radius / (re * Math.max(1, flat));
  const bulgeRe = p.bulgeSize * (1 + .45 * ctx.wEllip);
  const bulge = spheroidFit(index, edge(Math.max(.025, bulgeRe), Math.max(.2, p.bulgeFlat)));
  // The older stars' own arms, their strength marked by the 1, belong to the accepted look (stellar-field.wgsl accepted_look).
  const slim = isAccepted(p), mark = slim ? acceptedMark(p) : 0, arms = mark && mark + (p.scaffoldOnly ? 0 : p.armStrength);
  table.set([
    Math.cos(ctx.barAngleRad), Math.sin(ctx.barAngleRad), p.barLen, p.barLen * (slim && mark !== 8 ? p.barWidth ?? .066 : Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q))),
    bulgeRe, p.bulgeFlat, index, p.bpPseudobulge ?? 0,
    n, arms, p.armWidth, p.thick,
    ctx.wBar, p.seed % 1024, layerReach(ctx, radius), 0,
    ...bulge.slice(0, 3), Number(!!ctx.placedPopulations),
  ]);
  // Match the extended stellar envelope used by the heating quadrature.
  const f = Math.min(1, Math.max(0, (p.gcSwarm ?? 0) / .65));
  const icl = f*f*(3-2*f);
  const haloN = 1.6 + .8*icl;
  const haloRe = 1.75 + .9*icl, haloFlat = Math.max(p.bulgeFlat*.95, .52);
  table.set([haloRe, haloFlat, haloN, bulge[3],
    ...spheroidFit(haloN, edge(haloRe, haloFlat))], 20 + 256 * 12);
  // Each row: eight unwrapped arm phases (interpolated before taking the angular distance), then for the stars over and
  // under 1 Gyr their light over exp(-r / SCENE_RD), and the depth of their arms (physics/stellar-ages.ts).
  const ages = lightByAge(ctx), old = shapeOf(ages, 3), middle = shapeOf(ages, 2), depth = p.scaffoldOnly ? 0 : armDepth(p.armStrength, ctx.wFlocc);
  for (let i = 0; i < 256; i++) {
    const r = i / 64;
    const j = 20 + 12 * i;
    for (let a = 0; a < n; a++) table[j + a] = spiralArmAngleAtR(ctx, a, r);
    const kin = evalSpiralKinematics(ctx, Math.max(.01, r));
    // The accepted disc's light a unit area is that of an exponential of unit integral, one group for all its field stars.
    table.set([slim ? 1 / (2 * Math.PI * SCENE_RD ** 2) : old[i]!, slim ? 0 : middle[i]!, depth, middleDepth(depth, n, ctx.tanPitch, kin.kappa / kin.omega)], j + 8);
  }
  return table;
}
