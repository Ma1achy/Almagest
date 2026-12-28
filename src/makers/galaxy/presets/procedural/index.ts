import { broken } from '../../../../core/result';
import { thinDisc, HEIGHT_STARS } from '../../scene/disc-height';
import { carriedClusters, clusterStarLum, hiiClusters, type HiiPopulation } from '../../scene/regions/hii-clusters';
import { sceneDust } from '../../physics/gas/birthplace';
import { placeContext, placeParams, setPlaceContext } from '../../physics/gas/flow/place-disc';
import { f16BitsToF32 } from './half';
export { f16BitsToF32 };
import { remnants } from '../../physics/remnant/population';
import { discMean } from '../../physics/gas/scene';
import { VolumeKind } from '../../types';
import { emitFractalDustSubsystem as emitS0Dust } from '../../subsystems/s0-dust';
import { absorbedLuminosity } from '../../physics/dust-budget';
import { bins, radialPair } from '../../physics/gas/field';
import { solveVertical } from '../../physics/gas/flow/vertical';
import { metaArchetype, metaComponent } from '../../types';
import { absolutePitchOffset, USE_GALAXY_POTENTIAL } from '../../physics/galaxy-model';
import { DUST_RD_RATIO, SCENE_RD } from '../../../../core/math/dynamics-units';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_FGSTARS } from '../../../../universe/stream/names';
import { fromVotesPhotometricFull, type Gz2CatalogExtras } from '../from-votes-photometric';
import { collideDust, deformSplatRange, mapPoint, newMapSample } from '../../scene/deformation';
import { buildGalaxyScene, sceneDustBudget } from '../../scene/galaxy-spec';
import { galaxyScale } from '../../scene/units';
import { unevenAt } from '../../physics/gas/flow/uneven';
import { impliedPhotons } from '../../physics/gas/light/ionisation';
import { smoothstep01, tierBudgets } from '../../subsystems/galaxy-field';
import { stellarLight, sfActivityOf } from '../../scene/stellar/populations';
import { youngGroups } from '../../physics/stars/young';
import { bolometricUvNirPerLr } from '../../spectrum/stellar-spectra';
import { emitDiffuseStellarSubsystem } from '../../subsystems/stars/diffuse-stellar';
import { groupsPlaced, isAccepted, showcaseRegions } from '../../generator';
import * as accepted from '../../generator/catalogue';
import { emitFractalDustSubsystem } from '../../subsystems/fractal-dust';
import { VT_IDENTITY, vtPlace, type VtPlace } from '../../scene/placement';
import { CARRY_MOST, carriedGas, moveBirths, type CarriedField } from '../../scene/carried';
import { youngSources } from '../../scene/regions/young-map';
import { lightByAge } from '../../physics/stellar/ages';
import {
  buildGalaxyStructureContext,
  type ClusterNebulaAnchor,
  type GalaxyStructureContext,
} from '../../subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../subsystems/hii-nebulae';
import {
  emitStarClustersSubsystem,
  type ObRootDonor,
  type ObRootDonorCapture,
} from '../../subsystems/stars/star-clusters';
import { SplatBufferWriter } from '../../subsystems/writer';
import {
  Word, copySplatRecords,
  RADIATIVE_SPLAT_3D_FLOATS,
  SPLAT_RESIDUAL_FLOATS,
  SplatArchetype,
  SplatComponent,
  type ProceduralGalaxyParams,
} from '../../types';

import { PRESETS, type CorePresetId } from '../galaxies';
export { PRESETS, type CorePresetId };

export function defaultParams(
  overrides: Partial<ProceduralGalaxyParams> = {},
): ProceduralGalaxyParams {
  const p = { ...structuredClone(PRESETS.spiral), stellarMixing: 1, ...overrides };
  if (USE_GALAXY_POTENTIAL) {
    p.pitchOffsetDeg ??= overrides.pitchDeg === undefined ? 0 : absolutePitchOffset(p);
  }
  return p;
}

export function fromVotesPhotometric(
  row: Record<string, number>,
  seed = 7,
  intrinsicLum1e6LsunR = 18000,
  extras: Gz2CatalogExtras = {},
): ProceduralGalaxyParams {
  return fromVotesPhotometricFull(row, seed, intrinsicLum1e6LsunR, extras).params;
}

export interface ProceduralGenerationOptions {
  /** How far the work is, 0 to 1, by the time its parts take (measured on spirals: clusters a quarter, regions of glowing gas most of the rest). */
  readonly onShare?: (share: number) => void;
  readonly onBirthsReady?: (ctx: GalaxyStructureContext, resolved: number) => void;
  readonly obRootDonorSceneRevision?: string;
}

export interface GeneratedSplatBuffers {
  readonly obRootDonors?: readonly ObRootDonor[];
  splats: Float32Array<ArrayBuffer>;
  residuals: Float32Array<ArrayBuffer>;
  count: number;
  structureCtx: GalaxyStructureContext;
  galaxies?: { ctx: GalaxyStructureContext; place: VtPlace; carried?: CarriedField }[];
  carried?: { ctx: GalaxyStructureContext; field: CarriedField };
  resolvedStarLum1e6LsunR: number;
  mappedLineLum1e6LsunR: number;
  mappedStarLum1e6LsunR: number;
  absorbedBol1e6Lsun: number;
  emittedIr1e6Lsun: number;
  dustColumnBudget: number;
  hRDust: number;
  hZDust: number;
  ringREff: number;
  flowDisturbance?: Float32Array<ArrayBuffer>;
}

function unpackHalf2x16Bits(bits: number): [number, number] {
  return [f16BitsToF32(bits & 0xffff), f16BitsToF32((bits >>> 16) & 0xffff)];
}

export interface GalaxyEmitOverrides {
  readonly exactBudgetMode?: boolean;
  readonly dustBudget?: number;
  readonly foregroundLum1e6LsunR?: number;
  readonly starburstGain?: number;
  readonly carried?: number;
}

function withLight(ctx: GalaxyStructureContext): GalaxyStructureContext {
  ctx.lightAges ??= lightByAge(ctx);
  return ctx;
}

let placeDisc: { key: string; ctx: GalaxyStructureContext } | undefined;
let drawnHii: { ctx: GalaxyStructureContext; key: string; at: ObRootDonor[]; hii: HiiPopulation } | undefined;

function unevenPoints(ctx: GalaxyStructureContext, writer: SplatBufferWriter): void {
  const t = ctx.uneven!, place = (c: { x: number; y: number; z: number }) => { const u = unevenAt(t, c.x, c.y); return { ...u, x: c.x + u.shift[0], y: c.y + u.shift[1], z: c.z + u.height }; };
  const before = new Map<number, [number, number]>(), moved: [number, number, number][] = [];
  for (let i = 0; i < writer.count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS, meta = writer.words[o + Word.meta]!, part = metaComponent(meta), kind = metaArchetype(meta);
    if (part === SplatComponent.BULGE || part === SplatComponent.HALO || part === SplatComponent.FOREGROUND_STAR) continue;
    const u = place({ x: writer.buf[o]!, y: writer.buf[o + 1]!, z: writer.buf[o + 2]! });
    writer.buf[o] = u.x; writer.buf[o + 1] = u.y;
    if (part !== SplatComponent.CLUMP || kind === VolumeKind.STELLAR) continue;
    writer.buf[o + 2] = u.z;
    const x = writer.buf[o + Word.log_amp]!, light = x > 20 ? x : Math.log1p(Math.exp(x)), sum = before.get(kind) ?? [0, 0];
    sum[0] += light; sum[1] += light * u.births; before.set(kind, sum); moved.push([o, kind, light * u.births]);
  }
  for (const [o, kind, light] of moved) { const [was, now] = before.get(kind)!, l = light * (now ? was / now : 1); writer.buf[o + Word.log_amp] = l > 20 ? l : Math.log(Math.expm1(Math.max(l, 1e-9))); }
  for (const rows of [ctx.young]) if (rows) {
    const sum = [0, 0];
    for (let i = 0; i < rows.length; i += 5) { const u = place({ x: rows[i]!, y: rows[i + 1]!, z: 0 }); rows[i] = u.x; rows[i + 1] = u.y; for (const c of [0, 1]) sum[c]! += rows[i + 3 + c]! *= u.births; }
    for (let i = 0; i < rows.length; i += 5) for (const c of [0, 1]) rows[i + 3 + c]! /= sum[c] || 1;
  }
  const all = ctx.hii?.clusters ?? [], q = all.reduce((s, c) => s + c.q, 0), kept = all.map(c => { const u = place({ x: c.centre[0], y: c.centre[1], z: c.centre[2] }); return u; }), sumQ = all.reduce((s, c, i) => s + c.q * kept[i]!.births, 0);
  const mass = all.reduce((s, c) => s + c.massMsun, 0), sumM = all.reduce((s, c, i) => s + c.massMsun * kept[i]!.births, 0), gathers = new Set<object>();
  all.forEach((c, i) => {
    const u = kept[i]!, k = u.births * (sumQ ? q / sumQ : 1), m = u.births * (sumM ? mass / sumM : 1), d = [u.x - c.centre[0], u.y - c.centre[1], u.z - c.centre[2]] as const;
    c.centre = [u.x, u.y, u.z]; c.cloudAt = [c.cloudAt[0] + d[0], c.cloudAt[1] + d[1], c.cloudAt[2] + d[2]];
    c.q *= k; c.massMsun *= m;
    for (const other of c.others) { other.centre = [other.centre[0] + d[0], other.centre[1] + d[1], other.centre[2] + d[2]]; other.massMsun *= m; }
    if (c.gather && !gathers.has(c.gather)) { gathers.add(c.gather); c.gather.at = [c.gather.at[0] + d[0], c.gather.at[1] + d[1], c.gather.at[2] + d[2]]; }
  });
  for (const s of ctx.remnants?.shells ?? []) { const u = place({ x: s.centre[0], y: s.centre[1], z: s.centre[2] }); s.centre = [u.x, u.y, u.z]; }
  for (const a of ctx.anchors) if (a.kind) Object.assign(a, (({ x, y, z }) => ({ x, y, z }))(place(a)));
}

export function withFrame(ctx: GalaxyStructureContext): GalaxyStructureContext {
  if (ctx.gas) return withLight(ctx);
  const params = { ...ctx.params, gasFraction: 1e-7, collisionalRing: 0, polarRing: 0, ramPressure: 0, kpcPerUnit: galaxyScale(ctx.params) };
  const { gas } = buildGalaxyStructureContext(params, true);
  return { ...withLight(ctx), params, gas, gasFree: true };
}

export function generateProceduralSplats(
  params: ProceduralGalaxyParams,
  options?: ProceduralGenerationOptions,
): GeneratedSplatBuffers {
  const scene = buildGalaxyScene(params);
  if (scene.galaxies.length === 1 && scene.galaxies[0]!.map === null) {
    return isolated(generateGalaxySplats(params, options), params);
  }
  const parts = scene.galaxies.map(({ spec, map }) =>
    emitPlacedGalaxy(spec.params, map, emissionSettings(params, scene, spec.params), options));
  return assembleScene(params, scene, parts, options);
}

export function isolated(only: GeneratedSplatBuffers, params: ProceduralGalaxyParams) {
  const ctx = only.structureCtx;
  return ctx.gas || (params.subjectMode ?? 'galaxy') !== 'galaxy' ? only : { ...only, galaxies: [{ ctx: withFrame(ctx), place: VT_IDENTITY }] };
}

export function emissionSettings(params: ProceduralGalaxyParams,
  scene: ReturnType<typeof buildGalaxyScene>, child: ProceduralGalaxyParams): GalaxyEmitOverrides {
  return {
    exactBudgetMode: Math.max(0, Math.round(params.nStellar)) <= 1800,
    starburstGain: scene.starburstGain,
    carried: Math.floor((params.nStellar <= 3500 ? CARRY_MOST / 6 : CARRY_MOST) / Math.max(1, scene.galaxies.filter(g => g.map?.kind === 'tidal').length)),
    foregroundLum1e6LsunR: params.intrinsicLum1e6LsunR,
    dustBudget: scene.dynamics || params.placements?.length || scene.galaxies.length > 1 || scene.galaxies[0]!.map ? child.nDustEmit : undefined,
  };
}

export function emitPlacedGalaxy(params: ProceduralGalaxyParams,
  map: ReturnType<typeof buildGalaxyScene>['galaxies'][number]['map'],
  settings: GalaxyEmitOverrides, options?: ProceduralGenerationOptions) {
  const part = generateGalaxySplats(params, options, settings);
  if (!map) return part;
  const place = vtPlace(map), own = map.kind === 'tidal' ? withLight(part.structureCtx.gas ? part.structureCtx : buildGalaxyStructureContext(params, true)) : undefined;
  const whole = isAccepted(params) && !map.starsStay;
  const field = own && !whole ? carriedGas(own, map, place, settings.carried) : undefined;
  if (own && field) { own.young ??= youngSources(part.splats, part.count, 0, 1, VT_IDENTITY); moveBirths(own, map, place, part.splats, part.count); }
  const flowDisturbance = new Float32Array(part.count);
  deformSplatRange(part.splats, new Uint32Array(part.splats.buffer), 0, part.count, map, flowDisturbance);
  return { ...part, flowDisturbance, ...own && field && { carried: { ctx: own, field } } };
}

export function assembleScene(
  params: ProceduralGalaxyParams,
  scene: ReturnType<typeof buildGalaxyScene>,
  parts: GeneratedSplatBuffers[],
  options?: ProceduralGenerationOptions,
): GeneratedSplatBuffers {
  const total = parts.reduce((n, part) => n + part.count, 0);
  if (scene.dynamics) collideDust(parts);
  const splats = new Float32Array(new ArrayBuffer(Math.max(total, 1) * RADIATIVE_SPLAT_3D_FLOATS * 4));
  const words = new Uint32Array(splats.buffer);
  const anchors: ClusterNebulaAnchor[] = [];
  const donors: ObRootDonor[] = [];
  const smp = newMapSample();
  let offset = 0;
  let resolved = 0;
  let mapped = 0, mappedStars = 0;
  let absorbed = 0;
  let emittedIr = 0;
  scene.galaxies.forEach((g, gi) => {
    const part = parts[gi]!;
    copySplatRecords(splats, offset, part.splats, part.count);
    if (gi > 0) {
      for (let i = offset; i < offset + part.count; i++) {
        const o = i * RADIATIVE_SPLAT_3D_FLOATS + Word.seed_id;
        words[o] = (words[o]! + (gi << 24)) >>> 0;
      }
    }
    for (const a of part.structureCtx.anchors) {
      const x = g.map ? mapPoint(g.map, [a.x, a.y, a.z], a.kind === 0, smp).x : [a.x, a.y, a.z];
      anchors.push({
        ...a,
        x: x[0]!,
        y: x[1]!,
        z: x[2]!,
        radius: a.radius * (g.map?.scale ?? 1),
        ...(a.macroRootSlot !== undefined ? { macroRootSlot: a.macroRootSlot + offset } : {}),
      });
    }
    for (const d of part.obRootDonors ?? []) {
      const x = g.map ? mapPoint(g.map, [...d.positionHr], false, smp).x : [...d.positionHr];
      donors.push({ ...d, macroIndex: d.macroIndex + offset, positionHr: [x[0]!, x[1]!, x[2]!] });
    }
    resolved += part.resolvedStarLum1e6LsunR;
    mapped += part.mappedLineLum1e6LsunR;
    mappedStars += part.mappedStarLum1e6LsunR;
    absorbed += part.absorbedBol1e6Lsun;
    emittedIr += part.emittedIr1e6Lsun;
    offset += part.count;
  });

  const first = parts[0]!;
  return {
    ...(options?.obRootDonorSceneRevision !== undefined ? { obRootDonors: donors } : {}),
    splats: splats.subarray(0, total * RADIATIVE_SPLAT_3D_FLOATS) as Float32Array<ArrayBuffer>,
    residuals: new Float32Array(new ArrayBuffer(total * SPLAT_RESIDUAL_FLOATS * 4)),
    count: total,
    structureCtx: { ...first.structureCtx, params, anchors, placedPopulations: true },
    galaxies: scene.galaxies.map((g, i) => {
      const own = parts[i]!.structureCtx, torn = parts[i]!.carried;
      if (torn) return { ctx: torn.ctx, place: vtPlace(g.map), carried: torn.field };
      return { ctx: withFrame(own.gas ? own : buildGalaxyStructureContext(g.spec.params, true)), place: vtPlace(g.map) };
    }),
    resolvedStarLum1e6LsunR: resolved,
    mappedLineLum1e6LsunR: mapped,
    mappedStarLum1e6LsunR: mappedStars,
    absorbedBol1e6Lsun: absorbed,
    emittedIr1e6Lsun: emittedIr,
    dustColumnBudget: parts.reduce((sum, part) => sum + part.dustColumnBudget, 0),
    hRDust: first.hRDust,
    hZDust: first.hZDust,
    ringREff: first.ringREff,
  };
}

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

  if (subj === 'star' || subj === 'artefact') {
    const nStars = subj === 'star' ? 9 : 4;
    const writer = new SplatBufferWriter(nStars);
    const bright = Math.min(Math.max(params.starSubjectBright ?? 0.9, 0.1), 1.5);
    const lumScale = (params.intrinsicLum1e6LsunR / 18000) * 1850 * bright;
    if (subj === 'star') {
      writer.emit({
        x: 0,
        y: 0,
        z: 1.25,
        sx: 0.001,
        sy: 0.001,
        sz: 0.001,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        lum1e6Lsun: lumScale,
        u0: 9.58,
        u1: 0.0,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0,
        clsId: 4,
        component: SplatComponent.FOREGROUND_STAR,
        archetype: SplatArchetype.POINT_STAR,
        isForegroundStar: true,
        seedId: 310000,
      });
    }
    const nCompStars = subj === 'star' ? 8 : 4;
    for (let k = 0; k < nCompStars; k++) {
      const x = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 0) - 0.5) * 4.8;
      const y = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 1) - 0.5) * 4.8;
      const z = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 2) - 0.5) * 4.8;
      const uL = randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 3);
      const uA = randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 4);
      writer.emit({
        x,
        y,
        z,
        sx: 0.001,
        sy: 0.001,
        sz: 0.001,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        lum1e6Lsun: (params.intrinsicLum1e6LsunR / 18000) * (12 + 65 * Math.pow(uL, 2.6)),
        u0: uA > 0.92 ? 8.85 + 0.35 * uA : 9.42 + 0.68 * uA,
        u1: -0.08,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0,
        clsId: 4,
        component: SplatComponent.FOREGROUND_STAR,
        archetype: SplatArchetype.POINT_STAR,
        isForegroundStar: true,
        seedId: 310100 + k,
      });
    }
    withLight(ctx);
    const cnt = writer.count;
    return {
      ...(donorCapture ? { obRootDonors: donorCapture.records } : {}),
      splats: writer.buf.subarray(0, cnt * RADIATIVE_SPLAT_3D_FLOATS) as Float32Array<ArrayBuffer>,
      residuals: new Float32Array(new ArrayBuffer(cnt * SPLAT_RESIDUAL_FLOATS * 4)),
      count: cnt,
      structureCtx: ctx,
      resolvedStarLum1e6LsunR: 0,
      mappedLineLum1e6LsunR: 0,
      mappedStarLum1e6LsunR: 0,
      absorbedBol1e6Lsun: 0,
      emittedIr1e6Lsun: 0,
      dustColumnBudget: 0,
      hRDust: DUST_RD_RATIO * SCENE_RD,
      hZDust: 0.04,
      ringREff: 1.0,
    };
  }

  const nStarTotal = Math.max(0, Math.round(params.nStellar));
  const exactBudgetMode = overrides.exactBudgetMode ?? nStarTotal <= 1800;
  const usual = exactBudgetMode ? 1 : tierBudgets(undefined).nStellarMacro / tierBudgets(params.qualityTier).nStellarMacro;

  const nDustMaxPool =
    params.enableFractalDust === false || params.dust <= 1e-4
      ? 0
      : (overrides.dustBudget ?? sceneDustBudget(params, exactBudgetMode));

  const nFgActual = Math.max(0, Math.round(params.nFgStars));

  const sfActivity = sfActivityOf(params);
  const gcStrength = params.scaffoldOnly ? 0.0 : Math.max(params.gcSwarm ?? 0, 0.0);
  const agnStrength = params.scaffoldOnly ? 0.0 : Math.max(params.agnStrength ?? 0, 0.0);

  let nDiffPool = 0;
  let nHiiMax = 0;
  let nAgnMax = 0;
  let nGcMax = 0;
  let nObMax = 0;

  if (exactBudgetMode) {
    const rawNHii =
      params.enableHiiNebulae === false || sfActivity <= 1e-4
        ? 0
        : Math.round(nStarTotal * Math.min(0.02 + 0.07 * sfActivity, 0.1));
    const rawNAgn =
      params.enableStarClusters === false || agnStrength <= 1e-4
        ? 0
        : Math.max(4, Math.round(nStarTotal * 0.015 * agnStrength));
    const rawNGc =
      params.enableStarClusters === false || gcStrength <= 1e-4
        ? 0
        : Math.round(nStarTotal * Math.min(0.04 * gcStrength, 0.08));
    const rawNOb =
      params.enableStarClusters === false || sfActivity <= 1e-4
        ? 0
        : Math.round(nStarTotal * Math.min(0.03 + 0.11 * sfActivity, 0.14));
    nHiiMax = rawNHii;
    nAgnMax = rawNAgn;
    nGcMax = rawNGc;
    nObMax = rawNOb;
    nDiffPool =
      params.enableDiffuseStellar === false
        ? 0
        : Math.max(0, nStarTotal - nHiiMax - nAgnMax - nGcMax - nObMax);
  } else {
    nDiffPool = params.enableDiffuseStellar === false ? 0 : nStarTotal;
    const births = Math.min(nStarTotal * usual, Math.max(nStarTotal, tierBudgets(undefined).nStellarMacro));
    nHiiMax = params.enableHiiNebulae === false ? 0 : Math.round(births * 0.095);
    nAgnMax = params.enableStarClusters === false ? 0 : Math.max(24, Math.round(nStarTotal * 0.008));
    nGcMax = params.enableStarClusters === false ? 0 : Math.round(nStarTotal * 0.065);
    nObMax = params.enableStarClusters === false ? 0 : Math.round(births * 0.135);
  }

  const old = isAccepted(params), showcase = showcaseRegions(params), emitStars = old ? accepted.emitDiffuseStellarSubsystem : emitDiffuseStellarSubsystem;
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
      fieldSlot = emitStars(
        writer,
        ctx,
        nDiffPool,
        luminosity * light.diffuse,
        exactBudgetMode,
        light,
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
    const slot = emitStars(few, ctx, old ? many : HEIGHT_STARS, luminosity * light.diffuse, exactBudgetMode, light);
    const more = old && slot && light.field > 0 ? 1 + light.resolved / light.field : 1;
    for (let i = 0; i < few.count; i++) { const x = few.buf[i * RADIATIVE_SPLAT_3D_FLOATS + Word.log_amp] ?? -20; if (x >= -16) thinDisc(few, i, (x > 20 ? x : Math.log1p(Math.exp(x))) * (more > 1 && slot!(i) ? more : 1), sum); }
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
    if (!showcase) { emitHiiNebulaeSubsystem(target, ctx, nHiiMax, lum, sfActivity, exactBudgetMode, donors); return; }
    accepted.emitHiiNebulaeSubsystem(target, ctx, nHiiMax, lum, sfActivity, exactBudgetMode, donors);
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
    if (showcase) accepted.emitStarClustersSubsystem(compact, ctx, budget, capture);
    else emitStarClustersSubsystem(compact, ctx, budget, capture);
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
    const how = { ...(options?.onShare ? { onShare: (s: number) => options.onShare!(.28 + .44 * s) } : {}), fromDisc: ctx.params.gatheredClouds !== false, history: ctx.params.regionHistory !== false }, total = impliedPhotons(ctx.gas, smoothstep01(0, .05, sfActivity)), places = placeContext(ctx);
    const draw = (c: typeof ctx, at: readonly ObRootDonor[], sum?: number) => showcase ? accepted.hiiRegions(c.gas!, sceneDust(c), at) : hiiClusters(c.gas!, sceneDust(c), at, sum === undefined ? how : { ...how, total: sum });
    if (places === ctx) ctx.hii = draw(ctx, births!, total);
    else {
      const budget = { nAgnMax: 0, agnLum1e6LsunR: 0, agnStrength: 0, nGcMax: 0, gcLum1e6LsunR: 0, gcStrength: 0, nObMax, obLum1e6LsunR: luminosity * light.ob * burstGain, sfActivity, exactBudgetMode };
      const key = JSON.stringify([budget, how, showcase]);
      if (drawnHii?.ctx !== places || drawnHii.key !== key) {
        const at: ObRootDonor[] = [];
        (showcase ? accepted.emitStarClustersSubsystem : emitStarClustersSubsystem)(new SplatBufferWriter(Math.max(1, nObMax)), { ...places, anchors: [] }, budget, { sceneRevision: 'places', records: at });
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
    if (ctx.useDustColumn) {
      dustColumnBudget = emitFractalDustSubsystem(writer, ctx, nDustMaxPool, absorbedBol, exactBudgetMode);
    } else {
      emitS0Dust(writer, ctx, nDustMaxPool, absorbedBol, exactBudgetMode);
    }
  }

  const foregroundScale = (overrides.foregroundLum1e6LsunR ?? params.intrinsicLum1e6LsunR) / 18000;
  if (nFgActual > 0) {
    const fgLumBase = foregroundScale * 165;
    for (let k = 0; k < nFgActual; k++) {
      const x = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 0) - 0.5) * 5.2;
      const y = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 1) - 0.5) * 5.2;
      const z = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 2) - 0.5) * 1.2;
      const uLum = randF32(seed, STREAM_PHOTO_FGSTARS, k, 3);
      const uAge = randF32(seed, STREAM_PHOTO_FGSTARS, k, 4);
      writer.emit({
        x,
        y,
        z,
        sx: 0.002,
        sy: 0.002,
        sz: 0.002,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        lum1e6Lsun: fgLumBase * (0.35 + 2.4 * Math.pow(uLum, 2.2)),
        u0: uAge > 0.92 ? 8.75 + 0.45 * uAge : 9.38 + 0.72 * uAge,
        u1: 0.0,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0,
        clsId: 4,
        component: SplatComponent.FOREGROUND_STAR,
        archetype: SplatArchetype.POINT_STAR,
        isForegroundStar: true,
        seedId: 300000 + k,
      });
    }
  }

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
