import { deformSplatRange, mapPoint, newMapSample } from '../../scene/deformation';
import { collideDust } from '../../scene/tides/collision';
import { buildGalaxyScene } from '../../scene/galaxy-spec';
import { galaxyScale } from '../../scene/units';
import { isAccepted } from '../../generator';
import { VT_IDENTITY, vtPlace } from '../../scene/placement';
import { CARRY_MOST, carriedGas, moveBirths } from '../../scene/carried';
import { youngSources } from '../../scene/regions/young-map';
import { buildGalaxyStructureContext, type ClusterNebulaAnchor, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { type ObRootDonor } from '../../subsystems/stars/star-clusters';
import { Word, copySplatRecords, RADIATIVE_SPLAT_3D_FLOATS, SPLAT_RESIDUAL_FLOATS, type ProceduralGalaxyParams } from '../../types';
import { type ProceduralGenerationOptions, type GeneratedSplatBuffers, type GalaxyEmitOverrides } from './index';
import { withLight } from './light';
import { generateGalaxySplats } from './emission';

export function withFrame(ctx: GalaxyStructureContext): GalaxyStructureContext {
  if (ctx.gas) return withLight(ctx);
  const params = { ...ctx.params, gasFraction: 1e-7, collisionalRing: 0, polarRing: 0, ramPressure: 0, kpcPerUnit: galaxyScale(ctx.params) };
  const { gas } = buildGalaxyStructureContext(params, true);
  return { ...withLight(ctx), params, gas, gasFree: true };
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
