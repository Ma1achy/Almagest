import { LAMP_LIMIT, lampPacket } from '../tree';
import { succeeded, type Result } from '../../../../core/result';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { bandWidthHz } from '../../../../core/physics/light/spectrum/bands';
import type { Vec3 } from '../records';
import type { DirectionalLightSum, PlaceSourcesQuery, PlaceSourcesReading, ResolvedLightSource } from './records';

export function sumSources(query: PlaceSourcesQuery, visibleList: ResolvedLightSource[], hiddenList: ResolvedLightSource[],
  skyScatteredFromAirWm2: number): Result<PlaceSourcesReading, LightFault> {
  const maxStrong = Math.max(0, query.maxStrong ?? LAMP_LIMIT);
  const minStrongShare = Math.max(0, query.minStrongShare ?? 0);
  const widthHz = bandWidthHz(query.band);
  visibleList.sort((a, b) => b.irradianceWm2 - a.irradianceWm2 || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const packet = query.sample && lampPacket(visibleList, query.sample, skyScatteredFromAirWm2, query.observerNormal);
  if (packet && !packet.ok) return packet;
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
    ...packet && { lamps: packet.value },
    strong,
    hidden: hiddenList,
    background,
    totalIrradianceWm2: strongSumWm2 + background.totalIrradianceWm2,
  });
}
