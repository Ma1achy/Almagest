import { mixedDisc, starAges, STILL_CLUMPED } from './physics/star-ages';
import { ciottiSersicBn } from './subsystems/diffuse-stellar';
import { evalSpiralKinematics, spiralArmAngleAtR, type GalaxyStructureContext } from './subsystems/galaxy-field';

// DustClip ends with five header vectors, 256 arm rows and two halo vectors.
export const STELLAR_PATTERN_FLOATS = 20 + 256 * 12 + 8;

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
    Math.cos(ctx.barAngleRad), Math.sin(ctx.barAngleRad), p.barLen, p.barLen * (p.barWidth ?? .066),
    p.bulgeSize * (1 + .45 * ctx.wEllip), p.bulgeFlat, index, p.bpPseudobulge ?? 0,
    n, p.scaffoldOnly ? 0 : p.armStrength, p.armWidth, p.thick,
    ctx.wBar, p.seed % 1024, p.warpStrength ?? 0, (p.warpAngleDeg ?? 0) * Math.PI / 180,
    ...spheroidFit(index), Number(!!ctx.placedPopulations),
  ]);
  // Match the extended stellar envelope used by the heating quadrature.
  const f = Math.min(1, Math.max(0, (p.gcSwarm ?? 0) / .65));
  const icl = f*f*(3-2*f);
  const haloN = 1.6 + .8*icl;
  table.set([1.75 + .9*icl, Math.max(p.bulgeFlat*.95, .52), haloN, .25,
    ...spheroidFit(haloN), 0], table.length - 8);
  const ages = starAges(p);
  if (ages) { table[table.length - 5] = Math.min(1, Math.max(0, p.clumpVdi ?? 0)); table[table.length - 1] = 1; }
  // Interpolate the unwrapped phases before taking the angular distance.
  for (let i = 0; i < 256; i++) {
    const r = i / 64;
    const j = 20 + 12 * i;
    for (let a = 0; a < n; a++) table[j + a] = spiralArmAngleAtR(ctx, a, r);
    const flow = evalSpiralKinematics(ctx, Math.max(.01, r));
    table[j + 8] = flow.dustPhaseRad;
    if (ages) {
      // Young and drifting light per area, and how far the drifting stars have run past the shock:
      // a few tens of Myr of the difference between disc and pattern. Their ages spread over a factor
      // of a hundred, so past a third of the way to the next arm they are no crest but a haze.
      const [first, second, third] = ages.layers, half = .33 * Math.PI / Math.max(1, n);
      table[j + 9] = mixedDisc([{ weight: first.share, scale: first.scale }, { weight: STILL_CLUMPED * second.share, scale: second.scale }], r);
      table[j + 10] = mixedDisc([{ weight: (1 - STILL_CLUMPED) * second.share, scale: second.scale }, { weight: third.share, scale: third.scale }], r);
      table[j + 11] = flow.dustPhaseRad + Math.max(-half, Math.min(half, flow.driftPerUnitTime));
    }
  }
  return table;
}
