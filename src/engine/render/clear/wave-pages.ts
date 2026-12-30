import { clamp } from '../../../core/math/vec';
import { whitecapShare } from '../../../makers/land/waters/light/spectrum';
import type { FourierSea } from './wave-surface';

export interface WaveSurfacePage {
  readonly size: number;
  readonly centreU: number;
  readonly centreV: number;
  readonly halfM: number;
  readonly data: Float32Array;
  readonly foamLife?: Float32Array;
}

// source: underwater/planet-ocean/src/dive/waves.rs Waves::lay() + ocean-2/planet-ocean/src/foam.rs whitecapShare fold ranking.
export function bakeWavePages(
  sea: FourierSea,
  centreU: number,
  centreV: number,
  specs: readonly (readonly [number, number])[],
  calm = 1,
): WaveSurfacePage[] {
  const targetShare = calm > 0.2 ? whitecapShare(sea.state.windSpeed10mMS) : 0;
  let totalSlopeVar = sea.tailSlopeVar;
  for (const b of sea.bands) totalSlopeVar += b.slopeVarUp + b.slopeVarCross;
  const sg = Math.max(1e-4, Math.sqrt(totalSlopeVar));
  const pages: WaveSurfacePage[] = [];
  for (const [halfM, size] of specs) {
    const data = new Float32Array(size * size * 4);
    const foldScore = targetShare > 2e-4 ? new Float32Array(size * size) : undefined;
    const texel = (2 * halfM) / size;
    for (let j = 0; j < size; j++) {
      const v = centreV - halfM + (j + 0.5) * texel;
      for (let i = 0; i < size; i++) {
        const u = centreU - halfM + (i + 0.5) * texel;
        const w = sea.sampleWorld(u, v, texel * 1.1, calm);
        const idx = j * size + i;
        const o = 4 * idx;
        data[o] = w.heightM;
        data[o + 1] = w.slopeX;
        data[o + 2] = w.slopeY;
        data[o + 3] = w.slopeVar;
        if (foldScore) foldScore[idx] = (1 - w.fold) + 0.22 * Math.hypot(w.slopeX, w.slopeY);
      }
    }
    let foamLife: Float32Array | undefined;
    if (foldScore) {
      const count = foldScore.length;
      const sorted = Float32Array.from(foldScore);
      sorted.sort();
      let lo = sorted[0]! - 0.2 * sg;
      let hi = sorted[count - 1]! + 0.2 * sg;
      for (let it = 0; it < 22; it++) {
        const mid = 0.5 * (lo + hi);
        let acc = 0;
        for (let k = count - 1; k >= 0; k--) {
          const val = sorted[k]!;
          if (val <= mid) break;
          acc += clamp((val - mid) / (0.10 * sg), 0, 1) * 0.96;
        }
        if (acc / count > targetShare) lo = mid;
        else hi = mid;
      }
      const cut = 0.5 * (lo + hi);
      foamLife = new Float32Array(count);
      for (let k = 0; k < count; k++) {
        const z = (foldScore[k]! - cut) / sg;
        foamLife[k] = z > 0 ? clamp(z / 0.10, 0, 1) * 0.96 : 0;
      }
    }
    pages.push({ size, centreU, centreV, halfM, data, foamLife });
  }
  return pages;
}
