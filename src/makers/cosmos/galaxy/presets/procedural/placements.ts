import { mapPoint, newMapSample } from '../../scene/deformation';
import { buildGalaxyScene } from '../../scene/galaxy-spec';
import { isAccepted } from '../../generator';
import { vtPlace } from '../../scene/placement';
import { CARRY_MOST, carriedGas, moveBirths } from '../../scene/carried';
import { youngGroups } from '../../physics/stars/young';
import { mat3ToQuatXyzw, quatToMat3 } from '../../scene/tides/axes';
import { mul3 } from '../../scene/tides/matrix';
import type { ClusterNebulaAnchor } from '../../subsystems/galaxy-field';
import { C_GLOBULAR } from '../../subsystems/stars/cluster-budgets';
import type { ClusterUnresolvedSource } from '../../subsystems/stars/cluster-king';
import { type ObRootDonor } from '../../subsystems/stars/star-clusters';
import { STELLAR_POINT_FLOATS, type ProceduralGalaxyParams } from '../../types';
import { joinStars } from '../../subsystems/stars/starfield/catalogue';
import { type ProceduralGenerationOptions, type GalaxyPopulation, type GalaxyEmitOverrides } from './index';
import { populateGalaxy } from './population';

export { withLight as withFrame } from './light';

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
  return placePopulation(populateGalaxy(params, options, settings), params, map, settings);
}

export function placePopulation(part: GalaxyPopulation, params: ProceduralGalaxyParams,
  map: ReturnType<typeof buildGalaxyScene>['galaxies'][number]['map'], settings: GalaxyEmitOverrides) {
  if (!map) return part;
  const place = vtPlace(map), own = map.kind === 'tidal' && part.structureCtx.gas ? part.structureCtx : undefined;
  const whole = isAccepted(params) && !map.starsStay;
  const field = own && !whole ? carriedGas(own, map, place, settings.carried) : undefined;
  if (own && field) {
    if (!own.young) {
      const young = youngGroups(own);
      if (young) {
        own.young = young.rows;
        own.youngStars = young.stars;
        own.youngStand = young.stand;
      }
    }
    moveBirths(own, map, place);
  }
  return { ...part, ...own && field && { carried: { ctx: own, field } } };
}

export function assembleScene(
  params: ProceduralGalaxyParams,
  scene: ReturnType<typeof buildGalaxyScene>,
  parts: GalaxyPopulation[],
  options?: ProceduralGenerationOptions,
): GalaxyPopulation {
  const foreground = parts.map(part => ({ buf: part.foreground, count: (part.foreground?.length ?? 0) / STELLAR_POINT_FLOATS }));
  const anchors: ClusterNebulaAnchor[] = [];
  const clusters: ClusterUnresolvedSource[] = [];
  const donors: ObRootDonor[] = [];
  const smp = newMapSample();
  const rq = new Float64Array(9);
  const rotMat = new Float64Array(9);
  let resolved = 0;
  let mapped = 0, mappedStars = 0;
  let absorbed = 0;
  let emittedIr = 0;
  scene.galaxies.forEach((g, gi) => {
    const part = parts[gi]!;
    const scale = g.map?.scale ?? 1;
    const placeRot = g.map ? mapPoint(g.map, [0, 0, 0], true, smp).J.map(axis => axis / scale) : undefined;
    const clustersInPlacedFrame = part.carried?.field.born === true;
    for (const c of part.structureCtx.clusters ?? []) {
      const rigid = clustersInPlacedFrame || c.concentration === C_GLOBULAR;
      const x = g.map ? mapPoint(g.map, [...c.center], rigid, smp).x : c.center;
      let quat: readonly [number, number, number, number] = c.quat;
      if (placeRot) {
        quatToMat3(c.quat[0], c.quat[1], c.quat[2], c.quat[3], rq);
        quat = mat3ToQuatXyzw(mul3(placeRot, rq, rotMat));
      }
      clusters.push({
        ...c,
        slot: clusters.length,
        seed: gi > 0 ? ((c.seed + (gi << 24)) >>> 0) : c.seed,
        center: [x[0]!, x[1]!, x[2]!],
        tidal: [c.tidal[0] * scale, c.tidal[1] * scale, c.tidal[2] * scale],
        quat,
      });
    }
    for (const a of part.structureCtx.anchors) {
      const x = g.map ? mapPoint(g.map, [a.x, a.y, a.z], a.kind === 0, smp).x : [a.x, a.y, a.z];
      anchors.push({
        ...a,
        x: x[0]!,
        y: x[1]!,
        z: x[2]!,
        radius: a.radius * (g.map?.scale ?? 1),
      });
    }
    for (const d of part.obRootDonors ?? []) {
      const x = g.map ? mapPoint(g.map, [...d.positionHr], false, smp).x : [...d.positionHr];
      donors.push({ ...d, macroIndex: donors.length, positionHr: [x[0]!, x[1]!, x[2]!] });
    }
    resolved += part.resolvedStarLum1e6LsunR;
    mapped += part.mappedLineLum1e6LsunR;
    mappedStars += part.mappedStarLum1e6LsunR;
    absorbed += part.absorbedBol1e6Lsun;
    emittedIr += part.emittedIr1e6Lsun;
  });

  const first = parts[0]!;
  return {
    ...(options?.obRootDonorSceneRevision !== undefined ? { obRootDonors: donors } : {}),
    ...(foreground.some(part => part.buf) && { foreground: joinStars(foreground) }),
    structureCtx: { ...first.structureCtx, params, anchors, clusters, stellarAllocation: undefined, placedPopulations: true },
    galaxies: scene.galaxies.map((g, i) => {
      const own = parts[i]!.structureCtx, torn = parts[i]!.carried;
      if (torn) return { ctx: torn.ctx, place: vtPlace(g.map), carried: torn.field };
      return { ctx: own, place: vtPlace(g.map) };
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
