import { ciottiSersicBn } from './diffuse/profile';
import { acceptedMark, isAccepted } from '../../generator/index';
import { SCENE_RD } from '../../../../core/physics/dynamics/dynamics-units';
import { layerReach } from '../../physics/stellar/layers';
import { BAR_Q } from '../../physics/stellar/bar';
import { middleDepth, lightByAge, shapeOf } from '../../physics/stellar/ages';
import { evalSpiralKinematics, spiralArmAngleAtR, type GalaxyStructureContext } from '../galaxy-field';

export const NEAR_ROWS = 16;
export const STELLAR_PATTERN_FLOATS = 20 + 256 * 12 + 8 + 4 * NEAR_ROWS;

// source: Prugniel and Simien, Sersic profile deprojection.
export function spheroidFit(index: number, edge = Infinity) {
  const bn = ciottiSersicBn(index);
  const slope = 1 - .6097 / index + .05463 / (index * index);
  const shape = (logR: number) => Math.exp(-slope * logR - bn * Math.exp(logR / index));
  const top = Math.min(Math.log(edge), 512 / 24 - 13);
  const floor = Number.isFinite(edge) ? shape(Math.log(edge)) : 0;

  const step = (top + 13) / 512;
  let integral = 0;
  for (let i = 0; i < 512; i++) {
    const logR = (i + .5) * step - 13;
    integral += Math.exp(3 * logR) * (shape(logR) - floor);
  }
  const norm = 1 / (4 * Math.PI * integral * step);
  return [bn, slope, norm, floor * norm] as const;
}

// source: near-infrared spiral arm contrast, Drimmel and Spergel (2001), Rix and Rieke (1993).
export function armDepth(strength: number, flocculent: number) {
  return .37 * Math.max(0, Math.min(1, strength)) ** 2.5 * (1 - .9 * flocculent);
}

export function stellarPattern(ctx?: GalaxyStructureContext, radius = Infinity) {
  const table = new Float32Array(STELLAR_PATTERN_FLOATS);
  if (!ctx) {
    table[19] = 1;
    return table;
  }
  const p = ctx.params;
  const n = Math.min(8, Math.max(0, p.arms));
  const index = Math.min(8, Math.max(.7, p.sersicN));

  const edge = (re: number, flat: number) => radius / (re * Math.max(1, flat));
  const bulgeRe = p.bulgeSize * (1 + .45 * ctx.wEllip);
  const bulge = spheroidFit(index, edge(Math.max(.025, bulgeRe), Math.max(.2, p.bulgeFlat)));

  const slim = isAccepted(p), mark = slim ? acceptedMark(p) : 0, arms = mark && mark + (p.scaffoldOnly ? 0 : p.armStrength);
  table.set([
    Math.cos(ctx.barAngleRad), Math.sin(ctx.barAngleRad), p.barLen, p.barLen * (slim && mark !== 8 ? p.barWidth ?? .066 : Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q))),
    bulgeRe, p.bulgeFlat, index, p.bpPseudobulge ?? 0,
    n, arms, p.armWidth, p.thick,
    ctx.wBar, p.seed % 1024, layerReach(ctx, radius), 0,
    ...bulge.slice(0, 3), Number(!!ctx.placedPopulations),
  ]);

  const f = Math.min(1, Math.max(0, (p.gcSwarm ?? 0) / .65));
  const icl = f*f*(3-2*f);
  const haloN = 1.6 + .8*icl;
  const haloRe = 1.75 + .9*icl, haloFlat = Math.max(p.bulgeFlat*.95, .52);
  table.set([haloRe, haloFlat, haloN, bulge[3],
    ...spheroidFit(haloN, edge(haloRe, haloFlat))], 20 + 256 * 12);

  const ages = lightByAge(ctx), old = shapeOf(ages, 3), middle = shapeOf(ages, 2), depth = p.scaffoldOnly ? 0 : armDepth(p.armStrength, ctx.wFlocc);
  for (let i = 0; i < 256; i++) {
    const r = i / 64;
    const j = 20 + 12 * i;
    for (let a = 0; a < n; a++) table[j + a] = spiralArmAngleAtR(ctx, a, r);
    const kin = evalSpiralKinematics(ctx, Math.max(.01, r));

    table.set([slim ? 1 / (2 * Math.PI * SCENE_RD ** 2) : old[i]!, slim ? 0 : middle[i]!, depth, middleDepth(depth, n, ctx.tanPitch, kin.kappa / kin.omega)], j + 8);
  }
  return table;
}
