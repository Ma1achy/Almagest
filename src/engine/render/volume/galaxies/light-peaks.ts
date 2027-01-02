import { fromHalf } from '../../../../core/memory/f16';
import { GALAXY_PEAK_RINGS } from './layout';

// source: record.wgsl galSampleLevel, a texel contributes up to one centre spacing away on either axis. Every coarser level has its own support.
function outside(side: number, half: number, starHalf: number) {
  return Float64Array.from({ length: side }, (_, i) => {
    const extent = (Math.abs(2 * i + 1 - side) + 2) * half / (side * starHalf);
    return extent * extent;
  });
}

const ring = (radius: number) => 4 * Math.min(GALAXY_PEAK_RINGS - 1, Math.floor(radius * GALAXY_PEAK_RINGS));
const halves = (data: Uint32Array) => new Uint16Array(data.buffer, data.byteOffset, 2 * data.length);

export function lightPeaks(stars: Uint32Array, layers: Uint32Array, dust: Uint32Array, glow: Uint32Array,
  starSide: number, layerSide: number, gasSide: number, starHalf: number, layerHalf: number, rMin: number, lnSpan: number) {
  const starPeaks = new Float32Array(4 * GALAXY_PEAK_RINGS), gasPeaks = new Float32Array(starPeaks.length);
  const heights = halves(layers), light = halves(stars), gas = halves(dust), aux = halves(glow);
  const extent = outside(layerSide, layerHalf, starHalf);
  for (let i = 0; i < layerSide; i++) for (let j = 0; j < layerSide; j++) {
    const k = ring(Math.sqrt(extent[i]! + extent[j]!)), at = 4 * (i * layerSide + j);
    gasPeaks[k + 2] = Math.max(gasPeaks[k + 2]!, 1 / fromHalf(heights[at + 2]!));
    gasPeaks[k + 3] = Math.max(gasPeaks[k + 3]!, 1 / fromHalf(heights[at + 3]!));
  }
  let at = 0;
  for (let side = starSide; side > 0; side >>= 1) {
    const reach = outside(side, starHalf, starHalf);
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
      const k = ring(Math.sqrt(reach[i]! + reach[j]!));
      for (let c = 0; c < 4; c++) starPeaks[k + c] = Math.max(starPeaks[k + c]!, light[at++]! & 0x7fff);
    }
  }
  for (let i = 0; i < starPeaks.length; i++) starPeaks[i] = fromHalf(starPeaks[i]!);
  at = 0;
  for (let side = gasSide; side > 0; side >>= 1) for (let i = 0; i < side; i++) {
    const k = ring(rMin * Math.exp(lnSpan * (i + 1.5) / side) / starHalf);
    for (let j = 0; j < side; j++, at += 4) {
      const depth = fromHalf(gas[at]!) + fromHalf(gas[at + 1]!) + fromHalf(gas[at + 2]!) + fromHalf(gas[at + 3]!) + fromHalf(aux[at + 3]!);
      gasPeaks[k] = Math.max(gasPeaks[k]!, depth);
      gasPeaks[k + 1] = Math.max(gasPeaks[k + 1]!, fromHalf(aux[at + 1]!));
    }
  }
  for (let i = starPeaks.length - 5; i >= 0; i--) {
    starPeaks[i] = Math.max(starPeaks[i]!, starPeaks[i + 4]!);
    gasPeaks[i] = Math.max(gasPeaks[i]!, gasPeaks[i + 4]!);
  }
  return { starPeaks, gasPeaks };
}
