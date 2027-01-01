import { roughInterfaceReflectance } from '../../../../core/physics/light/within/rough-interface';
import { makeSea, WATER } from '../../surfaces/sea';

export const ANGLES = 128, WINDS = 48, WIND_STEP_MS = 0.5;

export function makeInterfaceTable(): Float32Array<ArrayBuffer> {
  const table = new Float32Array((WINDS + 1) * (ANGLES + 1));
  for (let wind = 0; wind <= WINDS; wind++) {
    const slope = wind === 0 ? 0 : makeSea(wind * WIND_STEP_MS, WATER).mss;
    for (let angle = 0; angle <= ANGLES; angle++) {
      table[wind * (ANGLES + 1) + angle] = roughInterfaceReflectance(angle / ANGLES, WATER.n, slope, 24, 32);
    }
  }
  return table;
}
