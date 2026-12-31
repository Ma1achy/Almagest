import { lightSpeedMS } from '../../constants';
import { CONE_PARTS, coneSamples, EYE_BANDS, NATIVE_CURVES } from '../filters/cones';
import { W_M2_HZ_PER_NMGY } from '../planck';
import type { Bands } from './bands';
import { lineShare, type Lines } from './lines';

const EYE_CONE_REF = [0, 1, 2].map(c => coneSamples(c, CONE_PARTS));
const WAVELENGTH_BAND_WIDTH_RATIO = 0.14;

function isEyeConeBands(bands: Bands): boolean {
  for (let c = 0; c < 3; c++) {
    const samples = bands.channels[c]!;
    const ref = EYE_CONE_REF[c]!;
    if (samples.length !== ref.length) return false;
    for (let i = 0; i < ref.length; i++) {
      if (Math.abs(samples[i]![0] - ref[i]![0]) > 5e-4 || Math.abs(samples[i]![1] - ref[i]![1]) > 5e-4) return false;
    }
  }
  return true;
}

function coneCurveAt(channel: number, um: number): number {
  const curve = NATIVE_CURVES[EYE_BANDS[channel]!]!;
  if (um < curve.um[0]! || um > curve.um[curve.um.length - 1]!) return 0;
  const pos = (um - curve.um[0]!) / (curve.um[1]! - curve.um[0]!);
  const idx = Math.min(curve.t.length - 2, Math.max(0, Math.floor(pos)));
  const frac = pos - idx;
  const tVal = curve.t[idx]! * (1 - frac) + curve.t[idx + 1]! * frac;
  return tVal / curve.lnNorm;
}

export function linesSeen(bands: Bands, lines: Lines, fluxWm2Sr: number): [number, number, number] {
  const z1 = 1 + bands.z;
  if (isEyeConeBands(bands)) {
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (const [restUm, share] of lines) {
        const obsUm = restUm * z1;
        const obsNu = lightSpeedMS / (obsUm * 1e-6);
        sum += share * (fluxWm2Sr / obsNu) * coneCurveAt(c, obsUm) / (W_M2_HZ_PER_NMGY * z1 * z1);
      }
      out[c] = sum;
    }
    return out;
  }
  const shareVec = lineShare(bands, lines);
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    if (shareVec[c]! < 1e-6) continue;
    let meanUm = 0;
    let totalW = 0;
    for (const [um, w] of bands.channels[c]!) {
      meanUm += um * w;
      totalW += w;
    }
    meanUm /= Math.max(totalW, 1e-30);
    const widthRatio = bands.widths?.[c] ?? WAVELENGTH_BAND_WIDTH_RATIO;
    const dNu = (lightSpeedMS / (meanUm * 1e-6)) * widthRatio;
    out[c] = (shareVec[c]! * fluxWm2Sr) / (dNu * W_M2_HZ_PER_NMGY * z1 * z1 * z1);
  }
  return out;
}
