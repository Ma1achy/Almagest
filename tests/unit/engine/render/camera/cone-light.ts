import { EYE_BANDS, NATIVE_CURVES } from '../../../../../src/core/physics/light/filters/cones';
import { filterWindows } from '../../../../../src/core/physics/light/filters/windows';
import { lightSpeedUmS } from '../../../../../src/core/physics/constants';
import { planckUm, W_M2_HZ_PER_NMGY } from '../../../../../src/core/physics/light/planck';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';

const answer = channelsOf({ channels: EYE_BANDS.map((_, i) => [[[0.57, 0.54, 0.45][i]!, 1]]), z: 0, filters: EYE_BANDS.map(id => ({ id, windows: filterWindows(id) })) });
if (!answer.ok) throw new Error(JSON.stringify(answer.error));
export const cones = answer.value;

export function planckThroughCones(kelvin: number): readonly [number, number, number] {
  const through = EYE_BANDS.map((id, channel) => {
    const { um, t, lnNorm } = NATIVE_CURVES[id]!;
    let mean = 0;
    for (let i = 1; i < um.length; i++) {
      const middle = (um[i]! + um[i - 1]!) / 2, perHz = (planckUm(middle, kelvin) * middle * middle) / lightSpeedUmS;
      mean += ((t[i]! + t[i - 1]!) / 2) * Math.log(um[i]! / um[i - 1]!) * perHz;
    }
    return (mean / lnNorm / W_M2_HZ_PER_NMGY) * cones.wm2PerNmgy[channel]!;
  });
  return through as unknown as readonly [number, number, number];
}
