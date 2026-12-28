import { broken } from '../../../../../core/result';
import { thinDisc, HEIGHT_STARS } from '../../scene/disc-height';
import { clusterStarLum, hiiClusters, type HiiPopulation } from '../../scene/regions/hii-clusters';
import { carriedClusters } from '../../scene/regions/neighbours';
import { sceneDust } from '../../physics/gas/birthplace';
import { placeContext, placeParams, setPlaceContext } from '../../physics/gas/flow/place-disc';
import { remnants } from '../../physics/remnant/population';
import { discMean } from '../../physics/gas/scene';
import { absorbedLuminosity } from '../../physics/dust-budget';
import { bins } from '../../physics/gas/field';
import { radialPair } from '../../physics/gas/structure/columns';
import { solveVertical } from '../../physics/gas/flow/vertical';
import { DUST_RD_RATIO, SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { impliedPhotons } from '../../physics/gas/light/ionisation';
import { smoothstep01 } from '../../subsystems/galaxy-field';
import { stellarLight } from '../../scene/stellar/populations';
import { youngGroups } from '../../physics/stars/young';
import { bolometricUvNirPerLr } from '../../spectrum/emission/stellar-spectra';
import { showcaseClusters } from '../../generator/star-clusters';
import { showcaseGas } from '../../generator/gas/hii-nebulae';
import { catalogueStars } from '../../generator/diffuse-stellar';
import { emitDiffuseStellarSubsystem } from '../../subsystems/stars/diffuse-stellar';
import { groupsPlaced, isAccepted, showcaseRegions } from '../../generator';
import * as accepted from '../../generator/catalogue';
import { emitFractalDustSubsystem } from '../../subsystems/dust/fractal';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../subsystems/hii-nebulae';
import { emitStarClustersSubsystem, type ObRootDonor, type ObRootDonorCapture } from '../../subsystems/stars/star-clusters';
import { SplatBufferWriter } from '../../subsystems/writer';
import { Word, RADIATIVE_SPLAT_3D_FLOATS, SPLAT_RESIDUAL_FLOATS, type ProceduralGalaxyParams } from '../../types';
import { type ProceduralGenerationOptions, type GeneratedSplatBuffers, type GalaxyEmitOverrides } from './index';
import { unpackHalf2x16Bits } from './half';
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

export function* galaxySteps(params: ProceduralGalaxyParams, options: ProceduralGenerationOptions | undefined,
  overrides: GalaxyEmitOverrides, send?: (job: Blasts) => Promise<Shells>): Generator<Promise<Shells>, GeneratedSplatBuffers, Shells> {
  const sceneRevision = options?.obRootDonorSceneRevision;
  if (sceneRevision !== undefined && sceneRevision.trim() === '') {
    broken('OB root donor capture requires a nonempty canonical scene revision');
  }
  const donorCapture: ObRootDonorCapture | undefined = sceneRevision === undefined
    ? undefined
    : { sceneRevision, records: [] };
  if (params.gasFraction === 0 && overrides.dustBudget === undefined)
    params = { ...params, enableFractalDust: false, enableHiiNebulae: false };
  const ctx = buildGalaxyStructureContext(params, overrides.dustBudget === undefined);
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

  const diffCapBound = exactBudgetMode ? nDiffPool : Math.ceil(nDiffPool * 1.65) + 256;
  const totalCap = Math.max(
    1,
    diffCapBound + nHiiMax + nAgnMax + nGcMax + nObMax + nDustMaxPool + nFgActual,
  );
  const writer = new SplatBufferWriter(totalCap);

  const early = overrides.dustBudget === undefined && options?.onBirthsReady;
  const compact = early ? new SplatBufferWriter(nHiiMax + nAgnMax + nGcMax + nObMax) : writer;
  function emitDisc() {
    let fieldSlot: ((index: number) => boolean) | undefined;
    if (nDiffPool > 0) {
      fieldSlot = emitDiffuseStellarSubsystem(
        writer,
        ctx,
        nDiffPool,
        luminosity * light.diffuse,
        exactBudgetMode,
        light,
        stars,
      );
    }
    return fieldSlot;
  }
  const settle = (sum: [number, number], ctx: GalaxyStructureContext) => {
    if (!ctx.gas || !sum[0] || !sum[1]) return;
    ctx.gas.tables.vertical = solveVertical(ctx.gas.model, ctx.gas.tables.profiles, sum[0] / sum[1] * ctx.gas.kpcPerUnit * 1000);
    ctx.gas.referenceDensity = ctx.gas.dustRho(SCENE_RD, 0, 0);
  };
  const settleHeights = (ctx: GalaxyStructureContext) => {
    if (!ctx.gas || nDiffPool <= 0) return;
    const many = Math.round(nDiffPool * usual), few = new SplatBufferWriter(old ? exactBudgetMode ? many : Math.ceil(many * 1.65) + 256 : 2 * HEIGHT_STARS), sum: [number, number] = [0, 0];
    const slot = emitDiffuseStellarSubsystem(few, ctx, old ? many : HEIGHT_STARS, luminosity * light.diffuse, exactBudgetMode, light, stars);
    const more = old && slot && light.field > 0 ? 1 + light.resolved / light.field : 1;
    for (let i = 0; i < few.count; i++) {
      const x = few.buf[i * RADIATIVE_SPLAT_3D_FLOATS + Word.log_amp] ?? -20;
      if (x >= -16) thinDisc(few, i, (x > 20 ? x : Math.log1p(Math.exp(x))) * (more > 1 && slot!(i) ? more : 1), sum);
    }
    settle(sum, ctx);
  };
  settleHeights(ctx);
  const drawnIn = Object.keys(overrides).length || !ctx.gas?.tables?.mH2 ? null : placeParams(ctx.params);
  if (drawnIn) {
    const key = JSON.stringify([drawnIn, nDiffPool]);
    if (placeDisc?.key !== key) { const own = buildGalaxyStructureContext(drawnIn, true); settleHeights(own); placeDisc = { key, ctx: own }; }
    setPlaceContext(ctx, placeDisc.ctx);
  }
  let fieldSlot = early ? undefined : emitDisc();
  options?.onShare?.(.03);
  function emitRegions(target: SplatBufferWriter, donors?: readonly ObRootDonor[]) {
    if (!nHiiMax || sfActivity <= 1e-4) return;
    const lum = luminosity * light.hii * burstGain;
    emitHiiNebulaeSubsystem(target, ctx, nHiiMax, lum, sfActivity, exactBudgetMode, donors, showcase ? showcaseGas : undefined);
  }
  const capture = donorCapture ?? (ctx.gas && nHiiMax && nObMax
    ? { sceneRevision: 'local', records: [] } : undefined);
  const births = capture?.records;
  if (!ctx.gas) emitRegions(compact);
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
    emitStarClustersSubsystem(compact, ctx, budget, capture, clusters);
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
    const draw = (c: typeof ctx, at: readonly ObRootDonor[], sum?: number) => showcase ? accepted.hiiRegions(c.gas!, sceneDust(c), at) : hiiClusters(
      c.gas!, sceneDust(c), at, sum === undefined ? how : { ...how, total: sum });
    if (places === ctx) ctx.hii = draw(ctx, births!, total);
    else {
      const budget = {
        nAgnMax: 0, agnLum1e6LsunR: 0, agnStrength: 0, nGcMax: 0, gcLum1e6LsunR: 0, gcStrength: 0,
        nObMax, obLum1e6LsunR: luminosity * light.ob * burstGain, sfActivity, exactBudgetMode
      };
      const key = JSON.stringify([budget, how, showcase]);
      if (drawnHii?.ctx !== places || drawnHii.key !== key) {
        const at: ObRootDonor[] = [];
        emitStarClustersSubsystem(new SplatBufferWriter(Math.max(1, nObMax)), { ...places, anchors: [] }, budget, { sceneRevision: 'places', records: at }, clusters);
        drawnHii = { ctx: places, key, at, hii: draw(places, at) };
      }
      ctx.hii = carriedClusters(drawnHii.hii, drawnHii.at, births!, ctx.gas.kpcPerUnit, showcase ? undefined : total);
    }
  }

  if (blasts) {
    ctx.remnants = (pending ? yield pending : null) ?? makeRemnants(blasts, options?.onShare && (s => options.onShare!(.72 + .24 * s)));
    if (ctx.hii) ctx.hii.diffuseQ = Math.max(0, ctx.hii.diffuseQ - ctx.remnants.photons);
  }

  options?.onShare?.(.96);
  if (early) {
    early(ctx, resolvedStarLum);
    fieldSlot = emitDisc();
    const offset = writer.count;
    writer.words.set(compact.words.subarray(0, compact.count * RADIATIVE_SPLAT_3D_FLOATS),
      offset * RADIATIVE_SPLAT_3D_FLOATS);
    writer.count += compact.count;
    for (const anchor of ctx.anchors)
      if (anchor.macroRootSlot !== undefined) anchor.macroRootSlot += offset;
    capture?.records.forEach((d, i, records) => {
      records[i] = { ...d, macroIndex: d.macroIndex + offset };
    });
  }
  if (ctx.gas) emitRegions(writer, nObMax ? capture?.records : undefined);

  options?.onShare?.(.97);

  let balance: ReturnType<typeof absorbedLuminosity> | null = null;
  let absorbedBol = 0;
  if (nDustMaxPool > 0) {
    const gas = ctx.gas;
    const annuli = new Float64Array(gas ? bins : 0);
    const restoreField = fieldSlot && light.field > 0 ? light.resolved / light.field : 0;
    let totalBolStellar = 0;
    for (let i = 0; i < writer.count; i++) {
      const o = i * RADIATIVE_SPLAT_3D_FLOATS;
      const logAmp = writer.buf[o + Word.log_amp] ?? -20;
      if (logAmp < -16) continue;
      let lr = logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp));
      if (restoreField && fieldSlot!(i)) lr *= 1 + restoreField;
      const [u0Age, u1LogZ] = unpackHalf2x16Bits(writer.words[o + Word.spec01] ?? 0);
      const bol = lr * bolometricUvNirPerLr(u0Age, u1LogZ, writer.buf[o + Word.dust_or_neb] ?? 0);
      totalBolStellar += bol;
      if (gas) {
        const x = writer.buf[o]!, y = writer.buf[o + 1]!;
        const r = Math.hypot(x, y) * gas.kpcPerUnit;
        const { a, f } = radialPair(gas.tables, r);
        const index = a.index;
        annuli[index]! += (1 - f) * bol;
        annuli[index + 1]! += f * bol;
      }
    }
    const reserved = restoreField ? 0 : resolvedStarLum * bolometricUvNirPerLr(light.fieldAge, 0, 0);
    totalBolStellar += reserved;

    const meanAbsFrac = 1.0 - Math.exp(-0.82 * Math.min(Math.max(params.dust, 0), 1.6));
    if (gas) {
      const t = gas.tables;
      const tail = (r: number) => (1 + r / gas.model.rd) * Math.exp(-r / gas.model.rd);
      t.rings.forEach((a, i) => { annuli[i]! += reserved * (tail(a.lo) - (i + 1 === bins ? 0 : tail(a.hi))); });
    }
    balance = gas ? absorbedLuminosity(annuli, gas) : null;
    absorbedBol = balance?.absorbed ?? totalBolStellar * meanAbsFrac;
  }

  let dustColumnBudget = 0;
  if (nDustMaxPool > 0) {
    dustColumnBudget = emitFractalDustSubsystem(writer, ctx, nDustMaxPool, absorbedBol, exactBudgetMode, ctx.useDustColumn);
  }

  foregroundStars(params, overrides, nFgActual, seed, writer);

  if (ctx.uneven) unevenPoints(ctx, writer);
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
    resolvedStarLum1e6LsunR: resolvedStarLum + clusterStarLum(ctx),
    mappedLineLum1e6LsunR: ctx.gas?.ionised?.mapped ?? 0,
    mappedStarLum1e6LsunR: (ctx.gas?.ionised?.mappedStars ?? 0) - clusterStarLum(ctx),
    absorbedBol1e6Lsun: absorbedBol,
    emittedIr1e6Lsun: nDustMaxPool > 0 ? absorbedBol : 0,
    hRDust: balance?.hR ?? DUST_RD_RATIO * SCENE_RD,
    dustColumnBudget,
    hZDust: balance?.hZ ?? Math.max(params.thick * 0.34, 0.022),
    ringREff: ctx.rings && params.bar > 0 && !params.unrestricted ? ctx.rings.inner : Math.max(params.ringR, 0.45),
  };
}
