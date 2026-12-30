import { profileMs } from '../../../../../core/tape/profile';
import { dustHeating } from './heating';
import { broken } from '../../../../../core/result';
import { HEIGHT_STARS } from '../../scene/disc-height';
import { clusterStarLum, hiiClusters, hiiClustersSteps, type HiiPopulation } from '../../scene/regions/hii-clusters';
import { SLICE_MS } from '../../slices';
import { carriedClusters } from '../../scene/regions/neighbours';
import { sceneDust } from '../../physics/gas/birthplace';
import { placeContext, placeParams, setPlaceContext } from '../../physics/gas/flow/place-disc';
import { remnants } from '../../physics/remnant/population';
import { discMean } from '../../physics/gas/scene';
import { DUST_RD_RATIO, SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { impliedPhotons } from '../../physics/gas/light/ionisation';
import { smoothstep01 } from '../../subsystems/galaxy-field';
import { stellarLight } from '../../scene/stellar/populations';
import { youngGroups } from '../../physics/stars/young';
import { showcaseClusters } from '../../generator/star-clusters';
import { showcaseGas } from '../../generator/gas/hii-nebulae';
import { catalogueStars } from '../../generator/diffuse-stellar';
import { settleDisc } from '../../subsystems/stars/diffuse-stellar';
import { groupsPlaced, isAccepted, showcaseRegions } from '../../generator';
import * as accepted from '../../generator/catalogue';
import { dustColumn } from '../../subsystems/dust/fractal';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../subsystems/hii-nebulae';
import { emitStarClustersSubsystem, type ObRootDonor, type ObRootDonorCapture } from '../../subsystems/stars/star-clusters';
import { C_GLOBULAR } from '../../subsystems/stars/cluster-budgets';
import { SplatBufferWriter } from '../../subsystems/writer';
import { RADIATIVE_SPLAT_3D_FLOATS, SPLAT_RESIDUAL_FLOATS, type ProceduralGalaxyParams } from '../../types';
import { type ProceduralGenerationOptions, type GeneratedSplatBuffers, type GalaxyEmitOverrides } from './index';
import { withLight } from './light';
import { unevenPoints, starSubject, foregroundStars } from './subjects';
import { emissionBudget } from './budget';

let placeDisc: { key: string; ctx: GalaxyStructureContext } | undefined;
let drawnHii: { ctx: GalaxyStructureContext; key: string; at: ObRootDonor[]; hii: HiiPopulation } | undefined;

export function generateGalaxySplats(
  params: ProceduralGalaxyParams,
  options?: ProceduralGenerationOptions,
  overrides: GalaxyEmitOverrides = {},
): GeneratedSplatBuffers {
  const result = galaxySteps(params, options, overrides).next();
  if (!result.done) broken('Supply a worker to schedule remnants');
  return result.value;
}

export type Blasts = { ctx: GalaxyStructureContext; donors: readonly ObRootDonor[] };
type Shells = ReturnType<typeof remnants> | null;
export const makeRemnants = ({ctx, donors}: Blasts, share?: (s: number) => void) =>
  remnants(ctx.gas!, sceneDust(ctx), donors, discMean(ctx, ctx.gas!), share);

export function* galaxySteps(
  params: ProceduralGalaxyParams,
  options: ProceduralGenerationOptions | undefined,
  overrides: GalaxyEmitOverrides,
  send?: (job: Blasts) => Promise<Shells>,
  sliced = false,
): Generator<Promise<Shells> | null, GeneratedSplatBuffers, Shells> {
  const sceneRevision = options?.obRootDonorSceneRevision;
  if (sceneRevision !== undefined && sceneRevision.trim() === '') {
    broken('OB root donor capture requires a nonempty canonical scene revision');
  }
  const donorCapture: ObRootDonorCapture | undefined = sceneRevision === undefined
    ? undefined
    : { sceneRevision, records: [] };
  if (params.gasFraction === 0)
    params = { ...params, enableFractalDust: false, enableHiiNebulae: false };
  const ctx = buildGalaxyStructureContext(params);
  options?.onShare?.(.02);
  const subj = params.subjectMode ?? 'galaxy';
  const seed = params.seed >>> 0;

  if (subj === 'star' || subj === 'artefact') return starSubject(params, ctx, seed, subj, donorCapture);

  const {
    exactBudgetMode, usual, nDustMaxPool, nFgActual, sfActivity, gcStrength, agnStrength,
    nDiffPool, nHiiMax, nAgnMax, nGcMax, nObMax
  } = emissionBudget(params, overrides);

  const old = isAccepted(params), showcase = showcaseRegions(params);
  const stars = old ? catalogueStars : undefined;
  const clusters = showcase ? showcaseClusters : undefined;
  const light = old ? accepted.stellarLight(params, ctx) : stellarLight(params, ctx);
  const luminosity = params.intrinsicLum1e6LsunR;
  const resolvedStarLum = luminosity * light.resolved;
  const burstGain = overrides.starburstGain ?? 1;

  const writer = new SplatBufferWriter(nFgActual);
  const samples = old ? Math.round(nDiffPool * usual) : HEIGHT_STARS;
  const settleHeights = (own: GalaxyStructureContext) => {
    if (nDiffPool > 0) settleDisc(own, samples, exactBudgetMode, light, stars);
  };
  settleHeights(ctx);
  const drawnIn = !ctx.gas?.tables?.mH2 ? null : placeParams(ctx.params);
  if (drawnIn) {
    const key = JSON.stringify([drawnIn, nDiffPool]);
    if (placeDisc?.key !== key) { const own = buildGalaxyStructureContext(drawnIn, true); settleHeights(own); placeDisc = { key, ctx: own }; }
    setPlaceContext(ctx, placeDisc.ctx);
  }
  options?.onShare?.(.03);
  function emitRegions(donors?: readonly ObRootDonor[]) {
    if (!nHiiMax || sfActivity <= 1e-4) return;
    const lum = luminosity * light.hii * burstGain;
    emitHiiNebulaeSubsystem(ctx, nHiiMax, lum, sfActivity, exactBudgetMode, donors, showcase ? showcaseGas : undefined);
  }
  const capture = donorCapture ?? (ctx.gas && nHiiMax && nObMax
    ? { sceneRevision: 'local', records: [] } : undefined);
  const births = capture?.records;
  if (nAgnMax + nGcMax + nObMax > 0) {
    const budget = {
      nAgnMax,
      agnLum1e6LsunR: luminosity * light.agn,
      agnStrength,
      nGcMax,
      gcLum1e6LsunR: luminosity * light.gc,
      gcStrength,
      nObMax,
      obLum1e6LsunR: luminosity * light.ob * burstGain,
      sfActivity,
      exactBudgetMode,
    };
    emitStarClustersSubsystem(undefined, ctx, budget, capture, clusters);
    const young = groupsPlaced(params) ? youngGroups(ctx) : undefined;
    ctx.young = young?.rows;
    ctx.youngStars = young?.stars;
    ctx.youngStand = young?.stand;
  }
  withLight(ctx);
  options?.onShare?.(.28);
  const blasts = ctx.gas?.tables?.mH2 && nHiiMax && births && ctx.params.smallNebulae !== false ? { ctx, donors: births } : undefined;
  const pending = blasts && send?.(blasts);

  if (ctx.gas?.tables?.mH2 && nHiiMax && capture) {
    const how = {
      ...(options?.onShare ? { onShare: (s: number) => options.onShare!(.28 + .44 * s) } : {}),
      fromDisc: ctx.params.gatheredClouds !== false, history: ctx.params.regionHistory !== false
    },
      total = impliedPhotons(ctx.gas, smoothstep01(0, .05, sfActivity)),
      places = placeContext(ctx);
    const draw = function* (c: typeof ctx, at: readonly ObRootDonor[], sum?: number): Generator<null, HiiPopulation> {
      if (showcase) return accepted.hiiRegions(c.gas!, sceneDust(c), at);
      const opts = sum === undefined ? how : { ...how, total: sum };
      if (!sliced) return hiiClusters(c.gas!, sceneDust(c), at, opts);
      const steps = hiiClustersSteps(c.gas!, sceneDust(c), at, opts);
      let end = profileMs() + SLICE_MS;
      for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
        if (profileMs() >= end) { yield null; end = profileMs() + SLICE_MS; }
      }
    };
    if (places === ctx) ctx.hii = yield* draw(ctx, births!, total);
    else {
      const budget = {
        nAgnMax: 0, agnLum1e6LsunR: 0, agnStrength: 0, nGcMax: 0, gcLum1e6LsunR: 0, gcStrength: 0,
        nObMax, obLum1e6LsunR: luminosity * light.ob * burstGain, sfActivity, exactBudgetMode
      };
      const key = JSON.stringify([budget, how, showcase]);
      if (drawnHii?.ctx !== places || drawnHii.key !== key) {
        const at: ObRootDonor[] = [];
        emitStarClustersSubsystem(undefined, { ...places, anchors: [] }, budget, { sceneRevision: 'places', records: at }, clusters);
        drawnHii = { ctx: places, key, at, hii: yield* draw(places, at) };
      }
      ctx.hii = carriedClusters(drawnHii.hii, drawnHii.at, births!, ctx.gas.kpcPerUnit, showcase ? undefined : total);
    }
  }

  if (blasts) {
    ctx.remnants = (pending ? yield pending : null) ?? makeRemnants(blasts, options?.onShare && (s => options.onShare!(.72 + .24 * s)));
    if (ctx.hii) ctx.hii.diffuseQ = Math.max(0, ctx.hii.diffuseQ - ctx.remnants.photons);
  }

  options?.onShare?.(.96);
  if (overrides.dustBudget === undefined) options?.onBirthsReady?.(ctx, resolvedStarLum);
  if (ctx.gas) emitRegions(nObMax ? capture?.records : undefined);
  const mappedStars = ctx.hii ? ctx.gas?.ionised.mappedStars ?? 0 : 0;
  if (luminosity > 0) {
    let youngLum = 0, globularLum = 0;
    for (const cluster of ctx.clusters ?? []) {
      if (cluster.concentration === C_GLOBULAR) globularLum += cluster.lum1e6LsunR;
      else youngLum += cluster.lum1e6LsunR;
    }
    const ob = youngLum / luminosity, gc = globularLum / luminosity, hii = mappedStars / luminosity;
    const diffuse = 1 - light.resolved - ob - gc - hii;
    if (diffuse < 0) broken('Keep resolved, regional and cluster starlight within the galaxy luminosity.');
    ctx.stellarAllocation = { diffuse, hii, ob, gc, agn: 0 };
  }
  const resolvedRegionStars = clusterStarLum(ctx);

  options?.onShare?.(.97);

  const balance = nDustMaxPool > 0 && ctx.gas ? dustHeating(ctx, ctx.gas) : undefined;
  const absorbedBol = balance?.absorbed ?? 0;
  let dustColumnBudget = 0;
  if (nDustMaxPool > 0) {
    dustColumnBudget = dustColumn(ctx);
  }

  foregroundStars(params, overrides, nFgActual, seed, writer);

  if (ctx.uneven) unevenPoints(ctx);
  const finalCount = writer.count;
  const splats = writer.buf.subarray(
    0,
    finalCount * RADIATIVE_SPLAT_3D_FLOATS,
  ) as Float32Array<ArrayBuffer>;
  const residuals = new Float32Array(new ArrayBuffer(finalCount * SPLAT_RESIDUAL_FLOATS * 4));

  return {
    ...(donorCapture ? { obRootDonors: donorCapture.records } : {}),
    splats,
    residuals,
    count: finalCount,
    structureCtx: ctx,
    resolvedStarLum1e6LsunR: resolvedStarLum + resolvedRegionStars,
    mappedLineLum1e6LsunR: ctx.gas?.ionised?.mapped ?? 0,
    mappedStarLum1e6LsunR: mappedStars - resolvedRegionStars,
    absorbedBol1e6Lsun: absorbedBol,
    emittedIr1e6Lsun: balance?.emittedIr ?? 0,
    hRDust: balance?.hR ?? DUST_RD_RATIO * SCENE_RD,
    dustColumnBudget,
    hZDust: balance?.hZ ?? Math.max(params.thick * 0.34, 0.022),
    ringREff: ctx.rings && params.bar > 0 && !params.unrestricted ? ctx.rings.inner : Math.max(params.ringR, 0.45),
  };
}
