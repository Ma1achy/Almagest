import { clamp01 } from '../math';
import { specificGasConstant, type WeatherWorld } from '../records';
import type { ColumnProfileInput, SkyDiagnosis } from './cloud-kinds';
import { readProfile } from './precip';

type Profile = Pick<ColumnProfileInput, 'heightsM' | 'windEastMS' | 'windNorthMS' | 'relativeHumidity'>;

export function parcelFlow(profile: Profile, baseM: number, topM: number) {
  const change = (values: Float64Array) => readProfile(profile.heightsM, values, topM) - readProfile(profile.heightsM, values, baseM);
  const humidity = readProfile(profile.heightsM, profile.relativeHumidity, (baseM + topM) / 2);
  return { shearEastMS: change(profile.windEastMS), shearNorthMS: change(profile.windNorthMS), dry: clamp01(1 - humidity) };
}

export type ParcelFlow = ReturnType<typeof parcelFlow> & { riseMS: number };

export function flowingSky(world: WeatherWorld, col: ColumnProfileInput, sky: SkyDiagnosis): SkyDiagnosis {
  // source: Deardorff convective velocity scale w*³ = g z_i H / (ρ c_p T), substituting the ideal gas density.
  const buoyancy = world.gravityMS2 * specificGasConstant(world) * Math.max(0, col.sensibleHeatFluxWM2)
    / (col.pressurePa[0]! * world.heatCapacityJKgK);
  const riseMS = Math.cbrt(col.mixedDepthM * buoyancy);
  const { heaps, storm } = sky;
  const flow = (baseM: number, topM: number, speedMS: number) => ({ ...parcelFlow(col, baseM, topM), riseMS: speedMS });
  return {
    ...sky,
    heaps: { ...heaps, flow: flow(heaps.baseM, heaps.baseM + heaps.depthM, riseMS) },
    storm: { ...storm, flow: flow(storm.baseM, storm.topM, storm.updraughtMS) },
    sheets: sky.sheets.map(sheet => {
      const verticalMS = readProfile(col.heightsM, col.verticalWindMS, (sheet.baseM + sheet.topM) / 2);
      const thermalMS = sheet.baseM <= col.mixedDepthM ? riseMS * sheet.lumpiness : 0;
      return { ...sheet, flow: flow(sheet.baseM, sheet.topM, thermalMS + verticalMS) };
    }),
  };
}
