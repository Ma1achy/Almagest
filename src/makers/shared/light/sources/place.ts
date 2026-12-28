import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { succeeded, type Result } from '../../../../core/result';
import { steps } from '../../../../universe/time/clock';
import { LIGHT_SPEED_M_S, bandWidthHz } from '../../../../core/physics/light/spectrum/bands';
import { directionalIntensityWPerSr, gives, takes, type GivesReading } from '../face';
import type { AirWindowsRecord, Vec3 } from '../records';
import { type OccluderSphere, type ContactOcclusionAnswer, defaultContactOcclusion } from '../sources';
import {
  type CandidateLightSource,
  type ResolvedLightSource,
  type DirectionalLightSum,
  type PlaceSourcesReading,
  type PlaceSourcesQuery,
} from './records';
import { subVec, normVec, dotVec } from './vector';
import { datedShare, solveRetardedDirect } from './travel';

export function sourcesForPlace(
  query: PlaceSourcesQuery,
): Result<PlaceSourcesReading, LightFault> {
  const contact = query.contact ?? defaultContactOcclusion;
  const maxStrong = Math.max(0, query.maxStrong ?? 8);
  const minStrongShare = Math.max(0, query.minStrongShare ?? 0);
  const widthHz = bandWidthHz(query.band);

  const directStates = query.candidates.map(cand => ({
    cand,
    retarded: solveRetardedDirect(query.observerPositionM, query.moment, cand.positionAt),
  }));

  const occluders: OccluderSphere[] = directStates
    .filter(s => (s.cand.radiusM ?? 0) > 0)
    .map(s => ({
      id: s.cand.id,
      positionM: s.retarded.sourcePosM,
      radiusM: s.cand.radiusM!,
    }));

  const evalAirTransmittance = (
    incomingDir: Vec3,
  ): Result<{ readonly trans: number; readonly scatterShare: number }, LightFault> => {
    if (!query.airAbove) return succeeded({ trans: 1, scatterShare: 0 });
    const up = query.observerNormal ?? [0, 0, 1];
    const zenithCosine = Math.max(0.03, dotVec(incomingDir, up));
    const slantAir: AirWindowsRecord = { ...query.airAbove, zenithCosine };
    const airRes = takes(slantAir, query.band, query);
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

  const intensityToward = (reading: GivesReading, dir: Vec3, cand: CandidateLightSource): number =>
    directionalIntensityWPerSr(reading, dir, cand);

  const visibleList: ResolvedLightSource[] = [];
  const hiddenList: ResolvedLightSource[] = [];
  let skyScatteredFromAirWm2 = Math.max(0, query.diffuseBackgroundWm2 ?? 0);

  for (const { cand, retarded } of directStates) {
    const env = datedShare(retarded.emittedMoment, cand.dated);
    if (!(env > 0)) continue;

    const giveRes = gives(cand.address, retarded.emittedMoment, query.band, query);
    if (!giveRes.ok) return giveRes;
    const g = giveRes.value;
    if (!(g.totalWatts > 0)) continue;

    const occ = askVisibility(cand.id, retarded.sourcePosM, cand.radiusM ?? 0);
    const toObserver = normVec(subVec(query.observerPositionM, retarded.sourcePosM)).dir;
    const intensityWPerSr = env * intensityToward(g, toObserver, cand);

    const dist2 = Math.max(1e-6, retarded.distanceM * retarded.distanceM);
    const unattenuatedWm2 = intensityWPerSr / dist2;
    let air = { trans: 0, scatterShare: 0 };
    if (occ.visibleShare > 0) {
      const airRes = evalAirTransmittance(occ.effectiveDirection);
      if (!airRes.ok) return airRes;
      air = airRes.value;
    }
    skyScatteredFromAirWm2 += unattenuatedWm2 * occ.visibleShare * air.scatterShare;

    const arrivingWm2 = unattenuatedWm2 * occ.visibleShare * air.trans;
    const entry: ResolvedLightSource = {
      id: cand.id,
      address: g.address,
      family: g.family,
      isEcho: false,
      direction: occ.effectiveDirection,
      distanceM: retarded.distanceM,
      angularHalfWidthRad: occ.angularHalfWidthRad,
      emittedMoment: retarded.emittedMoment,
      lightDelayS: retarded.delayS,
      extraEchoDelayS: 0,
      visibleShare: occ.visibleShare,
      airTransmittance: air.trans,
      ...(occ.hiddenBehind ? { hiddenBehind: occ.hiddenBehind } : occ.visibleShare > 0 && air.trans <= 1e-8 ? { hiddenBehind: query.airAbove?.address ?? 'atmosphere' } : {}),
      irradianceWm2: arrivingWm2,
      spectralFluxWm2Hz: widthHz > 0 ? arrivingWm2 / widthHz : 0,
      parts: g.parts.map(p => ({ ...p, watts: p.watts * env })),
    };

    if (arrivingWm2 > 0) {
      visibleList.push(entry);
    } else {
      hiddenList.push(entry);
    }
  }

  for (const refl of query.reflectors ?? []) {
    const reflPos0 = typeof refl.positionAt === 'function' ? refl.positionAt(query.moment) : refl.positionAt;
    const legObsVec = subVec(reflPos0, query.observerPositionM);
    const legObs = normVec(legObsVec);
    if (!(legObs.length > 0)) continue;
    const reflectMoment = query.moment - steps(legObs.length / LIGHT_SPEED_M_S);
    const reflPosM = typeof refl.positionAt === 'function' ? refl.positionAt(reflectMoment) : refl.positionAt;
    const obsToRefl = normVec(subVec(reflPosM, query.observerPositionM));

    const reflTakesRes = takes(refl.address, query.band, query);
    if (!reflTakesRes.ok) return reflTakesRes;
    const rt = reflTakesRes.value;
    const mode = refl.mode ?? 'both';
    const bounceShare =
      mode === 'reflect' ? rt.reflected : mode === 'scatter' ? rt.spread : rt.reflected + rt.spread;
    if (!(bounceShare > 0)) continue;

    for (const { cand, retarded: directRet } of directStates) {
      if (cand.id === refl.id) continue;
      // source: Two-leg echo retarded time t_emit_way = t_reflect - |p_refl - p_src(t_emit_way)| / c.
      const legSrc = solveRetardedDirect(reflPosM, reflectMoment, cand.positionAt);
      if (!(legSrc.distanceM > 0)) continue;

      const envWay = datedShare(legSrc.emittedMoment, cand.dated);
      if (!(envWay > 0)) continue;

      const giveWayRes = gives(cand.address, legSrc.emittedMoment, query.band, query);
      if (!giveWayRes.ok) return giveWayRes;
      const gWay = giveWayRes.value;
      if (!(gWay.totalWatts > 0)) continue;

      const srcToReflDir = normVec(subVec(reflPosM, legSrc.sourcePosM)).dir;
      const intensityToRefl = envWay * intensityToward(gWay, srcToReflDir, cand);

      const powerInterceptedAtReflW =
        (intensityToRefl / Math.max(1e-6, legSrc.distanceM * legSrc.distanceM)) *
        Math.max(0, refl.crossSectionAreaM2);
      const scatteredW = powerInterceptedAtReflW * bounceShare;
      const solidDiv = mode === 'reflect' ? 2 * Math.PI : 4 * Math.PI;
      const echoUnattenuatedWm2 =
        scatteredW / (solidDiv * Math.max(1e-6, obsToRefl.length * obsToRefl.length));

      const occEcho = askVisibility(
        `${cand.id}@echo:${refl.id}`,
        reflPosM,
        Math.sqrt(Math.max(0, refl.crossSectionAreaM2) / Math.PI),
      );

      let airEcho = { trans: 0, scatterShare: 0 };
      if (occEcho.visibleShare > 0) {
        const airEchoRes = evalAirTransmittance(occEcho.effectiveDirection);
        if (!airEchoRes.ok) return airEchoRes;
        airEcho = airEchoRes.value;
      }
      const echoArrivingWm2 = echoUnattenuatedWm2 * occEcho.visibleShare * airEcho.trans;
      const totalWayDelayS = (legSrc.distanceM + obsToRefl.length) / LIGHT_SPEED_M_S;
      const extraEchoDelayS = Math.max(0, totalWayDelayS - directRet.delayS);

      const echoEntry: ResolvedLightSource = {
        id: `${cand.id}->${refl.id}`,
        address: gWay.address,
        family: gWay.family,
        isEcho: true,
        echoOf: cand.id,
        viaReflector: refl.id,
        direction: occEcho.effectiveDirection,
        distanceM: obsToRefl.length,
        angularHalfWidthRad: occEcho.angularHalfWidthRad,
        emittedMoment: legSrc.emittedMoment,
        lightDelayS: totalWayDelayS,
        extraEchoDelayS,
        visibleShare: occEcho.visibleShare,
        airTransmittance: airEcho.trans,
        ...(occEcho.hiddenBehind ? { hiddenBehind: occEcho.hiddenBehind } : {}),
        irradianceWm2: echoArrivingWm2,
        spectralFluxWm2Hz: widthHz > 0 ? echoArrivingWm2 / widthHz : 0,
        parts: gWay.parts.map(p => ({
          ...p,
          name: `Echo of ${p.name} via ${refl.id}`,
          watts: p.watts * envWay * bounceShare,
        })),
      };

      if (echoArrivingWm2 > 0) visibleList.push(echoEntry);
      else hiddenList.push(echoEntry);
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
