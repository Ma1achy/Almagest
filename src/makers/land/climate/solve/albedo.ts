import { EARTH_PRESSURE_PA, clamp, iceAlbedo, mix, sat, shareBelow, smooth, snowAlbedo } from '../math';
import { oceanReflectance } from './ocean';
import type { SolverState } from './state';

export function cellAlbedo(st: SolverState, i: number, m: number, mu: number, red: number): number {
  const r = st.record;
  const cl = st.cloud[m]![i]!;
  const t = st.t[m]![i]!;
  const low = 1 - Math.min(mu, 1);
  const iceAlb = iceAlbedo(red);
  const ns = snowAlbedo(red);

  const soilVal = st.soil[m]![i]!;
  const wood = r.life && r.hasWater ? smooth(0.25, 0.8, soilVal) * smooth(268, 280, st.warmMax[i]!) : 0;
  const bare = r.hasWater ? mix(0.33, 0.15, smooth(0.05, 0.6, soilVal)) : 0.25;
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

  const gas = clamp(mix(0.095, 0.03, sat(red)) * (r.pressurePa / EARTH_PRESSURE_PA), 0, 0.65);
  const clear = gas + (1 - gas) * (1 - gas) * 0.92 * g;
  const white = 0.232 + 0.22 * low;
  return (1 - cl) * clear + cl * (white + (1 - white) * (1 - white) * 0.95 * g);
}
