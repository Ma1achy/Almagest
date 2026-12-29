import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { succeeded, type Result } from '../../../../core/result';
import { restBandOf } from '../../../../core/physics/light/spectrum/shift';
import { bandWidthHz } from '../../../../core/physics/light/spectrum/bands';
import { directionalIntensityWPerSr, gives, takes, type SpectralBand } from '../face';
import type { AirWindowsRecord, Vec3 } from '../records';
import { phaseHg } from '../../../../core/physics/light/phase.twin';
import { diffusePerSr } from '../reading';
import { pathsTo } from './paths';
import { type ContactOcclusionAnswer, defaultContactOcclusion } from '../sources';
import {
  type CandidateLightSource, type EchoReflector,
  type ResolvedLightSource,
  type DirectionalLightSum,
  type PlaceSourcesReading,
  type PlaceSourcesQuery,
} from './records';
import { dotVec } from './vector';
import { datedShare, solveRetardedDirect, type LightLeg } from './travel';

export function sourcesForPlace(
  query: PlaceSourcesQuery,
): Result<PlaceSourcesReading, LightFault> {
  const contact = query.contact ?? defaultContactOcclusion;
  const maxStrong = Math.max(0, query.maxStrong ?? 8);
  const minStrongShare = Math.max(0, query.minStrongShare ?? 0);
  const widthHz = bandWidthHz(query.band);

  const direct = pathsTo(query.candidates, query.observerPositionM, query.moment, query.observerVelocityMS, query.observerId);
  if (!direct.ok) return direct;
  const { legs, occluders } = direct.value;

  const evalAirTransmittance = (
    incomingDir: Vec3,
  ): Result<{ readonly trans: number; readonly scatterShare: number }, LightFault> => {
    if (!query.airAbove) return succeeded({ trans: 1, scatterShare: 0 });
    const up = query.observerNormal ?? [0, 0, 1];
    const zenithCosine = Math.max(0.03, dotVec(incomingDir, up));
    const slantAir: AirWindowsRecord = { ...query.airAbove, zenithCosine };
    const airRes = takes(slantAir, query.moment, query.band, query);
    if (!airRes.ok) return airRes;
    return succeeded({ trans: airRes.value.letThrough, scatterShare: airRes.value.spread });
  };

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
    const emitted = gives(cand.address, leg.emittedMoment, rest.value, query);
    if (!emitted.ok) return emitted;
    const g = emitted.value;
    if (!g.totalWatts) return succeeded(undefined);
    const last = bounce?.outgoing ?? leg;
    const via = bounce?.via;
    const radiusM = via ? Math.sqrt(via.crossSectionAreaM2 / Math.PI) : cand.radiusM ?? 0;
    const occ = askVisibility(via?.id ?? cand.id, last.sourcePosM, radiusM);
    const intensity = directionalIntensityWPerSr(g, leg.direction, cand);
    const incidentWm2 = env * intensity * leg.fluxFactor / leg.distanceM ** 2;
    const unattenuatedWm2 = bounce
      ? incidentWm2 * bounce.via.crossSectionAreaM2 * bounce.perSr * last.fluxFactor / last.distanceM ** 2
      : incidentWm2;
    let air = { trans: 0, scatterShare: 0 };
    if (occ.visibleShare > 0) {
      const airRes = evalAirTransmittance(occ.effectiveDirection);
      if (!airRes.ok) return airRes;
      air = airRes.value;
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
      ...via && { echoOf: cand.id, viaReflector: via.id },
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

  for (const cand of query.candidates) {
    if (cand.id === query.observerId) continue;
    const retarded = legs.get(cand.id)!;
    const received = receive(cand, retarded, retarded, query.band);
    if (!received.ok) return received;
  }
  for (const via of query.reflectors ?? []) {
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
    const paths = pathsTo(query.candidates, outgoing.sourcePosM, outgoing.emittedMoment, outgoing.velocityMS, via.id);
    if (!paths.ok) return paths;
    for (const cand of query.candidates) {
      if (cand.id === via.id) continue;
      const incoming = paths.value.legs.get(cand.id)!;
      const incident = contact.visibility({
        observerPositionM: outgoing.sourcePosM, moment: outgoing.emittedMoment, sourceId: cand.id,
        sourcePositionM: incoming.sourcePosM, sourceRadiusM: cand.radiusM ?? 0, occluders: paths.value.occluders,
      });
      const cosine = dotVec(incoming.direction, outgoing.direction);
      const normal = via.surfaceNormal ?? incident.effectiveDirection;
      const illuminated = Math.max(0, dotVec(normal, incident.effectiveDirection));
      const perSr = reflected * illuminated * diffusePerSr(dotVec(normal, outgoing.direction)) + spread * phaseHg(cosine, partition.value.asymmetryG ?? 0);
      const received = receive(cand, legs.get(cand.id)!, incoming, band.value, { via, outgoing, incident, share, perSr });
      if (!received.ok) return received;
    }
  }

  visibleList.sort((a, b) => b.irradianceWm2 - a.irradianceWm2 || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const sumVisibleWm2 = visibleList.reduce((s, x) => s + x.irradianceWm2, 0) + skyScatteredFromAirWm2;
  const strong: ResolvedLightSource[] = [];
  const mergedRest: ResolvedLightSource[] = [];

  for (const src of visibleList) {
    const share = sumVisibleWm2 > 0 ? src.irradianceWm2 / sumVisibleWm2 : 0;
    if (strong.length < maxStrong && share >= minStrongShare) {
      strong.push(src);
    } else {
      mergedRest.push(src);
    }
  }

  let restScalarWm2 = skyScatteredFromAirWm2;
  let fx = 0;
  let fy = 0;
  let fz = 0;
  for (const m of mergedRest) {
    restScalarWm2 += m.irradianceWm2;
    fx += m.irradianceWm2 * m.direction[0];
    fy += m.irradianceWm2 * m.direction[1];
    fz += m.irradianceWm2 * m.direction[2];
  }
  if (skyScatteredFromAirWm2 > 0 && query.observerNormal) {
    // source: Isotropic overhead sky hemisphere has mean normal cosine <cos theta> = 1/2.
    fx += 0.5 * skyScatteredFromAirWm2 * query.observerNormal[0];
    fy += 0.5 * skyScatteredFromAirWm2 * query.observerNormal[1];
    fz += 0.5 * skyScatteredFromAirWm2 * query.observerNormal[2];
  }

  const netMag = Math.hypot(fx, fy, fz);
  const meanDirection: Vec3 | null = netMag > 0 ? [fx / netMag, fy / netMag, fz / netMag] : null;
  const anisotropy = restScalarWm2 > 0 ? Math.min(1, netMag / restScalarWm2) : 0;

  const background: DirectionalLightSum = {
    countMerged: mergedRest.length,
    totalIrradianceWm2: restScalarWm2,
    spectralFluxWm2Hz: widthHz > 0 ? restScalarWm2 / widthHz : 0,
    netFluxVectorWm2: [fx, fy, fz],
    meanDirection,
    anisotropy,
    skyDiffuseWm2: skyScatteredFromAirWm2,
  };

  const strongSumWm2 = strong.reduce((s, x) => s + x.irradianceWm2, 0);

  return succeeded({
    observerPositionM: query.observerPositionM,
    moment: query.moment,
    band: query.band,
    strong,
    hidden: hiddenList,
    background,
    totalIrradianceWm2: strongSumWm2 + background.totalIrradianceWm2,
  });
}
