import { ciottiSersicBn } from './subsystems/diffuse-stellar';
import { evalSpiralKinematics, spiralArmAngleAtR, type GalaxyStructureContext } from './subsystems/galaxy-field';

// DustClip ends with five header vectors, 256 arm rows and two halo vectors.
export const STELLAR_PATTERN_FLOATS = 20 + 256 * 12 + 8;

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
  table.set([
    Math.cos(ctx.barAngleRad), Math.sin(ctx.barAngleRad), p.barLen, p.barLen * (p.barWidth ?? .066),
    bulgeRe, p.bulgeFlat, index, p.bpPseudobulge ?? 0,
    n, p.scaffoldOnly ? 0 : p.armStrength, p.armWidth, p.thick,
    ctx.wBar, p.seed % 1024, p.warpStrength ?? 0, (p.warpAngleDeg ?? 0) * Math.PI / 180,
    ...bulge.slice(0, 3), Number(!!ctx.placedPopulations),
  ]);
  // Match the extended stellar envelope used by the heating quadrature.
  const f = Math.min(1, Math.max(0, (p.gcSwarm ?? 0) / .65));
  const icl = f*f*(3-2*f);
  const haloN = 1.6 + .8*icl;
  const haloRe = 1.75 + .9*icl, haloFlat = Math.max(p.bulgeFlat*.95, .52);
  table.set([haloRe, haloFlat, haloN, bulge[3],
    ...spheroidFit(haloN, edge(haloRe, haloFlat))], table.length - 8);
  // Interpolate the unwrapped phases before taking the angular distance.
  for (let i = 0; i < 256; i++) {
    const r = i / 64;
    const j = 20 + 12 * i;
    for (let a = 0; a < n; a++) table[j + a] = spiralArmAngleAtR(ctx, a, r);
    table[j + 8] = evalSpiralKinematics(ctx, Math.max(.01, r)).dustPhaseRad;
  }
  return table;
}
