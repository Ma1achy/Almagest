import type { Vector3 } from '../../../../core/math/vec';
import { observer, xyzToRgb } from '../../../../core/physics/light/cie';
import { planckUm } from '../../../../core/physics/light/planck';
import { LUT } from './sky';

// source: cloud/cmb eye.py (CMF 360..830 nm at 1 nm step, 683 lm/W) using core/physics/light/cie.ts.
const CMF_SAMPLES = Array.from({ length: 471 }, (_, i) => {
  const nm = 360 + i;
  const [x, y, z] = observer(nm);
  return { um: nm * 1e-3, x: 683 * x * 1e-3, y: 683 * y * 1e-3, z: 683 * z * 1e-3 };
});

export function eyeXyz(temperatureK: number): Vector3 {
  if (!(temperatureK > 0)) return [0, 0, 0];
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < CMF_SAMPLES.length; i++) {
    const sample = CMF_SAMPLES[i]!;
    const radiance = planckUm(sample.um, temperatureK);
    x += radiance * sample.x;
    y += radiance * sample.y;
    z += radiance * sample.z;
  }
  return [x, y, z];
}

export function eyeRgb(temperatureK: number): Vector3 {
  const rgb = xyzToRgb(eyeXyz(temperatureK));
  return [Math.max(0, rgb[0]), Math.max(0, rgb[1]), Math.max(0, rgb[2])];
}

export function eyeLuminance(temperatureK: number): number {
  return eyeXyz(temperatureK)[1];
}

// source: cloud/cmb eye.py (_LUT, rgb_map).
export function eyeRgbTable(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * LUT.size);
  for (let i = 0; i < LUT.size; i++) {
    const tempK = Math.exp(LUT.from + (LUT.to - LUT.from) * i / (LUT.size - 1));
    const rgb = eyeRgb(tempK);
    out[4 * i] = Math.log(Math.max(rgb[0], 1e-60));
    out[4 * i + 1] = Math.log(Math.max(rgb[1], 1e-60));
    out[4 * i + 2] = Math.log(Math.max(rgb[2], 1e-60));
    out[4 * i + 3] = 0;
  }
  return out;
}
