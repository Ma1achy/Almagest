import { drySoilReflectance, planetAlbedo, wetSoilReflectance } from '../../../../core/physics/light/gas/planet-albedo';
import { iceAlbedo, mix, shareBelow, smooth, snowAlbedo } from '../../../../universe/systems/air/climate/math';
import { oceanReflectance } from './ocean';
import type { SolverState } from './state';

export function cellAlbedo(st: SolverState, i: number, m: number, mu: number, red: number): number {
  const r = st.record;
  const cl = st.cloud[m]![i]!;
  const t = st.t[m]![i]!;
  const iceAlb = iceAlbedo(red);
  const ns = snowAlbedo(red);

  const soilVal = st.soil[m]![i]!;
  const wood = r.life && r.hasWater ? smooth(0.25, 0.8, soilVal) * smooth(268, 280, st.warmMax[i]!) : 0;
  const bare = r.hasWater ? mix(drySoilReflectance, wetSoilReflectance, smooth(0.05, 0.6, soilVal)) : 0.25;
  const sn = st.snow[m]![i]!;
  const cover = sn / (sn + 12);
  let land = mix(bare, mix(ns, 0.30, wood), cover);
  if (st.ice[i]! > 20) land = Math.min(ns, 0.72);
  const sea = st.sea[i]!;
  let g = land;
  if (sea > 0) {
    const frozen = shareBelow(t - 270.6, 2.2);
    const wind = st.wind3[m]!;
    const vx = wind[3 * i]!, vy = wind[3 * i + 1]!, vz = wind[3 * i + 2]!;
    const windMS = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const water = mix(oceanReflectance(mu, windMS, st.oceanColumnReflectance), iceAlb + 0.10 * (ns - iceAlb), frozen);
    g = mix(land, water, sea);
  }

  return planetAlbedo(g, r.pressurePa, red, cl, mu);
}
