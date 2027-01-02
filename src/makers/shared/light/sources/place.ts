import { sumSources } from './sum';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { failed, succeeded, type Result } from '../../../../core/result';
import { restBandOf } from '../../../../core/physics/light/spectrum/shift';
import { bandWidthHz } from '../../../../core/physics/light/spectrum/bands';
import { directionalIntensityWPerSr, gives, takes, type SpectralBand } from '../face';
import { sub } from '../../../../core/math/vec';
import { throughAir } from './air-path';
import type { Vec3 } from '../records';
import { phaseHg } from '../../../../core/physics/light/phase.twin';
import { diffusePerSr } from '../reading';
import { pathsTo } from './paths';
import { type ContactOcclusionAnswer, defaultContactOcclusion } from '../sources';
import {
  type CandidateLightSource, type EchoReflector,
  type ResolvedLightSource,
  type PlaceSourcesReading,
  type PlaceSourcesQuery,
} from './records';
import { dotVec } from './vector';
import { datedShare, solveRetardedDirect, type LightLeg } from './travel';

export function sourcesForPlace(
  query: PlaceSourcesQuery,
): Result<PlaceSourcesReading, LightFault> {
  const contact = query.contact ?? defaultContactOcclusion;
  const widthHz = bandWidthHz(query.band);

  const byId = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const candidates = [...query.candidates].sort(byId);
  const direct = pathsTo(candidates, query.observerPositionM, query.moment, query.observerVelocityMS, query.observerId);
  if (!direct.ok) return direct;
  const { legs } = direct.value;
  const occluders = [...direct.value.occluders, ...query.occluders ?? []];

  const askVisibility = (sourceId: string, sourcePositionM: Vec3, sourceRadiusM: number): ContactOcclusionAnswer =>
    contact.visibility({
      observerPositionM: query.observerPositionM,
      observerNormal: query.observerNormal,
      observerBodyRadiusM: query.observerBodyRadiusM,
      horizonSine: query.horizonSine,
      sourceId,
      sourcePositionM,
      sourceRadiusM,
      occluders,
      moment: query.moment,
    });

  const visibleList: ResolvedLightSource[] = [];
  const hiddenList: ResolvedLightSource[] = [];
  let skyScatteredFromAirWm2 = Math.max(0, query.diffuseBackgroundWm2 ?? 0);

  function receive(cand: CandidateLightSource, direct: LightLeg, leg: LightLeg, band: SpectralBand,
    bounce?: { via: EchoReflector; outgoing: LightLeg; incident: ContactOcclusionAnswer; share: number; perSr: number }): Result<void, LightFault> {
    const env = datedShare(leg.emittedMoment, cand.dated);
    if (!env || !leg.distanceM) return succeeded(undefined);
    const rest = restBandOf(band, 1 / leg.frequencyRatio);
    if (!rest.ok) return rest;
    const emitted = cand.emission
      ? cand.emission(leg.emittedMoment, rest.value, bounce?.via.id ?? query.observerId)
      : gives(cand.address, leg.emittedMoment, rest.value, query);
    if (!emitted.ok) return emitted;
    const g = emitted.value;
    if (!g.totalWatts) return succeeded(undefined);
    const last = bounce?.outgoing ?? leg;
    const via = bounce?.via;
    const radiusM = via ? Math.sqrt(via.crossSectionAreaM2 / Math.PI) : cand.emittingRadiusM ?? cand.radiusM ?? 0;
    const occ = askVisibility(via?.id ?? cand.surroundsId ?? cand.id, last.sourcePosM, radiusM);
    const incomplete = occ.incomplete ?? bounce?.incident.incomplete;
    if (incomplete) return failed({ kind: 'unknown-target', address: g.address, missing: 'shadow path ' + incomplete });
    const intensity = directionalIntensityWPerSr(g, leg.direction, cand);
    const incidentWm2 = env * intensity * leg.fluxFactor / leg.distanceM ** 2;
    const unattenuatedWm2 = bounce
      ? incidentWm2 * bounce.via.crossSectionAreaM2 * bounce.perSr * last.fluxFactor / last.distanceM ** 2
      : incidentWm2;
    let air = { trans: 0, scatterShare: 0 };
    if (occ.visibleShare > 0) {
      const airRes = throughAir(query, query.band, last.sourcePosM, query.observerPositionM, occ.effectiveDirection);
      if (!airRes.ok) return airRes;
      air = airRes.value;
      if (bounce && query.observerBodyCenterM) {
        const first = throughAir(query, band, leg.sourcePosM, last.sourcePosM, bounce.incident.effectiveDirection);
        if (!first.ok) return first;
        air = { trans: air.trans * first.value.trans, scatterShare: air.scatterShare * first.value.trans };
      }
    }
    const visibleShare = occ.visibleShare * (bounce?.incident.visibleShare ?? 1);
    const hiddenBehind = bounce?.incident.hiddenBehind ?? occ.hiddenBehind;
    const visibleWm2 = unattenuatedWm2 * visibleShare;
    skyScatteredFromAirWm2 += visibleWm2 * air.scatterShare;
    const irradianceWm2 = visibleWm2 * air.trans;
    const lightDelayS = leg.delayS + (bounce?.outgoing.delayS ?? 0);
    const entry: ResolvedLightSource = {
      id: via ? `${cand.id}->${via.id}` : cand.id,
      address: g.address, family: g.family, isEcho: !!via,
      ...via && { echoOf: cand.id, viaReflector: via.id, viaAddress: typeof via.address === 'string' ? via.id : via.address.address },
      direction: occ.effectiveDirection, distanceM: last.distanceM, angularHalfWidthRad: occ.angularHalfWidthRad,
      emittedMoment: leg.emittedMoment, lightDelayS, extraEchoDelayS: Math.max(0, lightDelayS - direct.delayS),
      frequencyRatio: leg.frequencyRatio * (bounce?.outgoing.frequencyRatio ?? 1),
      visibleShare, airTransmittance: air.trans,
      ...hiddenBehind ? { hiddenBehind }
        : occ.visibleShare > 0 && !air.trans ? { hiddenBehind: query.airAbove?.address ?? 'atmosphere' } : {},
      irradianceWm2, spectralFluxWm2Hz: widthHz > 0 ? irradianceWm2 / widthHz : 0,
      parts: g.parts.map(p => ({
        ...p, name: via ? `Echo of ${p.name} via ${via.id}` : p.name, watts: p.watts * env * (bounce?.share ?? 1),
      })),
    };
    (irradianceWm2 > 0 ? visibleList : hiddenList).push(entry);
    return succeeded(undefined);
  }

  const excluded = query.excludeIds?.length ? new Set(query.excludeIds) : undefined;
  const wanted = query.onlyAddresses?.length ? new Set(query.onlyAddresses) : undefined;
  const addressOf = (cand: CandidateLightSource) => typeof cand.address === 'string' ? cand.address.trim() : cand.address.address;
  for (const cand of candidates) {
    if (cand.id === query.observerId || excluded?.has(cand.id)) continue;
    if (wanted && !wanted.has(addressOf(cand))) continue;
    const retarded = legs.get(cand.id)!;
    const received = receive(cand, retarded, retarded, query.band);
    if (!received.ok) return received;
  }
  if (query.includeEchoes !== false) for (const via of [...query.reflectors ?? []].sort(byId)) {
    const leg = solveRetardedDirect(query.observerPositionM, query.moment, via.positionAt, query.observerVelocityMS);
    if (!leg.ok) return leg;
    const outgoing = leg.value;
    if (!outgoing.distanceM || !(via.crossSectionAreaM2 > 0)) continue;
    const band = restBandOf(query.band, 1 / outgoing.frequencyRatio);
    if (!band.ok) return band;
    const partition = takes(via.address, outgoing.emittedMoment, band.value, query);
    if (!partition.ok) return partition;
    const reflected = via.mode === 'scatter' ? 0 : partition.value.reflected;
    const spread = via.mode === 'reflect' ? 0 : partition.value.spread;
    const share = reflected + spread;
    if (!share) continue;
    const paths = pathsTo(candidates, outgoing.sourcePosM, outgoing.emittedMoment, outgoing.velocityMS, via.id);
    if (!paths.ok) return paths;
    const covers = [...paths.value.occluders, ...query.occluders ?? []];
    for (const cand of candidates) {
      if (cand.id === via.id) continue;
      if (wanted && !wanted.has(addressOf(cand))) continue;
      const incoming = paths.value.legs.get(cand.id)!;
      const incident = contact.visibility({
        offsetFromEyeM: sub(outgoing.sourcePosM, query.observerPositionM),
        observerPositionM: outgoing.sourcePosM, moment: outgoing.emittedMoment, sourceId: cand.surroundsId ?? cand.id,
        sourcePositionM: incoming.sourcePosM, sourceRadiusM: cand.emittingRadiusM ?? cand.radiusM ?? 0, occluders: covers,
      });
      const cosine = dotVec(incoming.direction, outgoing.direction);
      const normal = via.surfaceNormal ?? incident.effectiveDirection;
      const illuminated = Math.max(0, dotVec(normal, incident.effectiveDirection));
      const perSr = reflected * illuminated * diffusePerSr(dotVec(normal, outgoing.direction)) + spread * phaseHg(cosine, partition.value.asymmetryG ?? 0);
      const received = receive(cand, legs.get(cand.id)!, incoming, band.value, { via, outgoing, incident, share, perSr });
      if (!received.ok) return received;
    }
  }

  return sumSources(query, visibleList, hiddenList, skyScatteredFromAirWm2);
}
