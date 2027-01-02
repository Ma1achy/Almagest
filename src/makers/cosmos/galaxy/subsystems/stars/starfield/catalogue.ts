import * as det from '../../../../../../core/math/det';
import { copyPointRecords, STELLAR_POINT_FLOATS, SourceShape, GalacticComponent, SourceProvenance, Word } from '../../../types';
import { starCountOf } from '../../../scene/crowd';
import { placeBaseCatalogue, type DeformationMap } from '../../../scene/deformation';
import type { GalaxyScene } from '../../../scene/galaxy-spec';
import { resolvedStarLumOf } from '../../../scene/stellar/populations';
import { galaxyScale } from '../../../scene/units';
import { regionMembers } from '../../../scene/regions/region-members';
import { buildGalaxyStructureContext, smoothstep01, tierBudgets, type GalaxyStructureContext } from '../../galaxy-field';
import { StellarPointWriter } from '../../writer';
import { SUN_POSITION } from '../../../catalogue/milky-way';
import { CATALOGUE_LOG_Z, catalogueStars, sunAmongStars } from '../../../scene/stellar/solar-neighbourhood';
import { pointMeta, writeBaseStars } from './base';
import { writePoint } from './points';

// source: Kroupa 2001 MNRAS 322 231: about 2% of stars by number exceed 1.5 Msun
const BRIGHT_TAIL_STAR_SHARE = 0.02;

export function rankCounts(ctx: GalaxyStructureContext, budgetNStellar: number, countShare: number) {
  const { params: p, wEllip } = ctx;
  const isScrub = budgetNStellar > 1800 && budgetNStellar <= 3500;
  const budgets = tierBudgets(p.qualityTier, isScrub);
  const rawTarget = budgetNStellar < 1000 ? 0 : budgets.baseResolvedStars;
  const sfSignal = Math.min(
    1.0,
    Math.max(p.knots, (p.polarRing ?? 0) * 0.7, (p.collisionalRing ?? 0) * 0.8),
  );
  const ellipMult = 0.22 + 0.78 * smoothstep01(0.0, 0.45, sfSignal);
  const countMult = wEllip * ellipMult + (1.0 - wEllip) * 1.0;
  const maxBright = Math.max(0, Math.floor(BRIGHT_TAIL_STAR_SHARE * starCountOf(ctx)));
  const nStars = Math.min(maxBright, Math.round(rawTarget * countMult * countShare));
  const nShared = rawTarget ? Math.min(maxBright, Math.round(tierBudgets(undefined).baseResolvedStars * countMult * countShare)) : 0, nMade = Math.max(nStars, nShared);

  return { nStars, nShared, nMade };
}

export function generateBaseStars(
  ctx: GalaxyStructureContext,
  resolvedStarLum1e6LsunR: number,
  budgetNStellar: number,
  countShare: number,
  births = ctx.gas ? ctx.anchors.filter(a => a.kind === 1) : [],
): { buf: Float32Array<ArrayBuffer>; count: number } {
  const p = ctx.params;
  const { nStars, nShared, nMade } = rankCounts(ctx, budgetNStellar, countShare);
  const catalogue = p.solarNeighbourhood ? catalogueStars(galaxyScale(p)).map(star => ({ ...star, seenAt: SUN_POSITION })) : [], sun = p.sun && sunAmongStars(galaxyScale(p));
  if (sun) catalogue.push({ ...sun, seenAt: [...sun.seenAt] });
  if (nStars <= 0 && !catalogue.length) {
    return { buf: new Float32Array(new ArrayBuffer(0)), count: 0 };
  }

  const writer = new StellarPointWriter(nStars + catalogue.length);
  writeBaseStars(writer, ctx, births, nMade, nShared, nStars, resolvedStarLum1e6LsunR);
  catalogue.forEach((star, i) => {
    writer.emit({
      x: star.x, y: star.y, z: star.z, sx: .0005, sy: .0005, sz: .0005,
      qx: star.seenAt[0], qy: star.seenAt[1], qz: star.seenAt[2], qw: 1,
      lum1e6Lsun: star.lum1e6LsunR, u0: star.age, u1: CATALOGUE_LOG_Z, tauV0: star.av, microDetail: -1 - star.depth, dustOrNeb: -star.visualScale,
      clsId: +(star.age < 7.5), component: GalacticComponent.DISC, archetype: SourceShape.POINT_STAR,
      provenance: SourceProvenance.PROCEDURAL_SUB_PSF_LOD, seedId: 400000 + i,
    });
  });

  return {
    buf: writer.buf.subarray(0, writer.count * STELLAR_POINT_FLOATS) as Float32Array<ArrayBuffer>,
    count: writer.count,
  };
}

export function placedStars(ctx: GalaxyStructureContext, map: DeformationMap | null, budget: number) {
  const part = generateBaseStars(ctx, resolvedStarLumOf(ctx.params, ctx),
    budget, ctx.params.nStellar / Math.max(budget, 1));
  if (ctx.hii) part.buf = joinStars([part, regionStars(ctx)], false);
  part.count = part.buf.length / STELLAR_POINT_FLOATS;
  if (map) placeBaseCatalogue(part.buf, part.count, map);
  return part;
}

export function composedStarCatalogue(scene: GalaxyScene, budget: number) {
  const contexts = scene.galaxies.map(({ spec }) => buildGalaxyStructureContext(spec.params));
  const stars = joinStars(scene.galaxies.map(({ map }, i) => placedStars(contexts[i]!, map, budget)));
  return { contexts, stars };
}

export function regionStars(ctx: GalaxyStructureContext): { buf: Float32Array<ArrayBuffer>; count: number } {
  const hii = ctx.hii, gas = ctx.gas;
  if (!hii || !gas || ctx.params.enableCameraStars === false) return { buf: new Float32Array(new ArrayBuffer(0)), count: 0 };
  const pc = 1000 * gas.kpcPerUnit, all = regionMembers(ctx);
  const writer = new StellarPointWriter(all.length);
  for (const { c, s } of all) writePoint(writer, c.centre[0] + s.at[0] / pc, c.centre[1] + s.at[1] / pc, c.centre[2] + s.at[2] / pc,
      gas.ionised.mappedStars * c.massMsun / hii.mass * s.light, 6 + det.log10(Math.max(c.ageMyr, 1)), c.logZ, .0005, pointMeta[2 * GalacticComponent.DISC + 1]!, 500000 + writer.count);
  return { buf: writer.buf.subarray(0, writer.count * STELLAR_POINT_FLOATS) as Float32Array<ArrayBuffer>, count: writer.count };
}

export function joinStars(parts: { buf: Float32Array<ArrayBuffer> | undefined; count: number }[], galaxies = true) {
  const total = parts.reduce((n, part) => n + part.count, 0);
  const buf = new Float32Array(total * STELLAR_POINT_FLOATS);
  const words = new Uint32Array(buf.buffer);
  let offset = 0;
  parts.forEach((part, gi) => {
    if (!part.buf) return;
    copyPointRecords(buf, offset, part.buf, part.count);
    if (galaxies && gi > 0) {
      for (let i = offset; i < offset + part.count; i++) {
        const o = i * STELLAR_POINT_FLOATS + Word.seed_id;
        words[o] = (words[o]! + (gi << 24)) >>> 0;
      }
    }
    offset += part.count;
  });
  return buf;
}
