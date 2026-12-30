import { showerCover } from '../../../../core/physics/matter/circulation';
import type { VapourRecord } from '../records';
import type { WeatherSample } from './column';
import type { CloudLayer, StormCloud } from './cloud-kinds';
import type { ParcelFlow } from './flow';

export interface CloudForm {
  readonly sheet?: CloudLayer;
  readonly tower?: StormCloud;
  readonly streetAlignment?: number;
  readonly cause: string;
  readonly baseM: number;
  readonly topM: number;
  readonly widthM: number;
  readonly cover: number;
  readonly extinctionPerKm: number;
  readonly radiusUm: number;
  readonly iceShare?: number;
  readonly condensate: VapourRecord;
  readonly vigour: number;
  readonly fray: number;
  readonly rolls: number;
  readonly holes: number;
  readonly driftEastMS: number;
  readonly driftNorthMS: number;
  readonly flow: ParcelFlow;
  readonly virgaDepthM?: number;
  readonly outflowM?: number;
  readonly riseToLidM?: number;
}

export function cloudForms(air: WeatherSample): CloudForm[] {
  const { sky: { sheets, heaps, storm, fog }, wind, lift } = air;
  const forms: CloudForm[] = [];
  const speedMS = Math.hypot(wind.eastMS, wind.northMS);
  const shear = speedMS > 0 ? wind.shearPerS * wind.mixedDepthM / speedMS : 0;
  const flow = {
    shearEastMS: wind.eastMS * shear, shearNorthMS: wind.northMS * shear,
    riseMS: wind.upMS, dry: 1 - air.relativeHumidity,
  };
  const ambient = { condensate: air.vapour, flow, driftEastMS: wind.eastMS, driftNorthMS: wind.northMS, holes: 0 };
  // source: sky/clouds.ts, boundary layer 9 μm, lifted droplets 8 μm.
  if (fog.extinctionPerKm > 0 && fog.depthM > 0) forms.push({
    ...ambient, cause: 'fog', baseM: 0, topM: fog.depthM, widthM: wind.mixedDepthM, cover: 1,
    extinctionPerKm: fog.extinctionPerKm, iceShare: fog.iceShare, radiusUm: 9,
    driftEastMS: fog.driftEastMS ?? wind.eastMS, driftNorthMS: fog.driftNorthMS ?? wind.northMS,
    vigour: fog.intensity, fray: 1 - fog.intensity, rolls: 0,
  });
  for (const s of sheets) if (s.cover > 0 && s.topM > s.baseM) forms.push({
    ...s, sheet: s, widthM: s.cellWidthM, vigour: Math.max(s.lumpiness, s.turrets, s.billowHeightM / (s.topM - s.baseM)),
    holes: Math.max(s.holes, s.cavumPits), condensate: s.condensate ?? air.vapour,
    radiusUm: s.radiusUm ?? 8, flow: s.flow ?? flow,
  });
  // source: weather/rust/src/clouds/column.rs, heap extinction 26/km and deep core optical depth 190.
  if (heaps.cover > 0 && heaps.depthM > 0) forms.push({
    ...ambient, streetAlignment: heaps.streetAlignment, cause: 'heaps', baseM: heaps.baseM, topM: heaps.baseM + heaps.depthM,
    widthM: 2 * heaps.halfWidthM, cover: heaps.cover, extinctionPerKm: 26, radiusUm: 8,
    vigour: heaps.vigour, fray: heaps.torn, rolls: heaps.streetAlignment, flow: heaps.flow ?? flow,
  });
  const depthM = storm.topM - storm.baseM;
  if (storm.intensity > 0 && depthM > 0) {
    const core = {
      ...ambient, cause: 'storm', baseM: storm.baseM, topM: storm.topM, widthM: 2 * storm.coreHalfWidthM,
      cover: showerCover, extinctionPerKm: 190 * storm.intensity * 1000 / depthM, radiusUm: 8,
      vigour: storm.intensity, fray: storm.mammatus, rolls: storm.rotation,
      flow: storm.flow ?? { ...flow, riseMS: storm.updraughtMS },
    };
    forms.push({ ...core, tower: storm });
    // source: old/clouds-orbit anvil.rs, the ice spreads below equilibrium and thins downwind. The updraught radius sets the mixing depth.
    const lidM = Math.min(lift.equilibriumM, storm.topM);
    const baseM = Math.max(storm.baseM, lift.glaciationLevelM, lidM - storm.coreHalfWidthM);
    if (storm.anvilShare > 0 && storm.anvilReachM > 0 && lidM > baseM) forms.push({
      ...core, baseM, topM: lidM, outflowM: storm.anvilReachM, iceShare: 1, riseToLidM: lidM - storm.baseM,
      extinctionPerKm: core.extinctionPerKm * storm.anvilShare * (lidM - baseM) / depthM,
    });
  }
  return forms;
}
