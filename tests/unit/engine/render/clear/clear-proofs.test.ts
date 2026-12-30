import { describe, expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { nativeAble, runNativeClear } from './native-clear';
import { CLEAR_PROOF_NAMES, buildClearProof } from './proofs';

const channels = (() => {
  const res = channelsOf(visibleBands);
  if (!res.ok) throw new Error('visibleBands invalid');
  return res.value;
})();

describe.runIf(nativeAble)('Clear visual proof scenes on shipping WGSL via native drawer', () => {
  it('renders every proof scene with finite non-zero physical radiance on compiled WGSL', () => {
    const view = { width: 16, height: 10, focalPx: 12 };
    for (const name of CLEAR_PROOF_NAMES) {
      const scene = buildClearProof(name, view, visibleBands, channels, 17);
      const gpu = runNativeClear(scene);

      let maxRad = 0;
      let sumRad = 0;
      for (let i = 0; i < gpu.radianceWm2Sr.length; i++) {
        const v = gpu.radianceWm2Sr[i]!;
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        if (v > maxRad) maxRad = v;
        sumRad += v;
      }
      expect(maxRad).toBeGreaterThan(0.05);
      expect(sumRad).toBeGreaterThan(0.2);
    }
  });

  it('exercises refraction, optical thickness, and crossing diagnostics across proofs', () => {
    const view = { width: 16, height: 10, focalPx: 12 };

    const lakeBelow = buildClearProof('lake-below', view, visibleBands, channels, 17);
    lakeBelow.viewMode = 'refraction';
    const lakeRefr = runNativeClear(lakeBelow);
    let tirPixels = 0;
    for (let i = 0; i < view.width * view.height; i++) {
      if (lakeRefr.radianceWm2Sr[3 * i]! > 4.0) tirPixels++;
    }
    expect(tirPixels).toBeGreaterThan(0);

    const greenhouse = buildClearProof('greenhouse-fog', view, visibleBands, channels, 29);
    greenhouse.viewMode = 'order';
    const ghOrder = runNativeClear(greenhouse);
    let maxCross = 0;
    for (let i = 0; i < view.width * view.height; i++) {
      maxCross = Math.max(maxCross, ghOrder.radianceWm2Sr[3 * i]!);
    }
    expect(maxCross).toBeGreaterThan(0.5);

    const visor = buildClearProof('visor-star', view, visibleBands, channels, 71);
    visor.viewMode = 'refraction';
    const visorRefr = runNativeClear(visor);
    let maxBend = 0;
    for (let i = 0; i < view.width * view.height; i++) {
      maxBend = Math.max(maxBend, visorRefr.radianceWm2Sr[3 * i + 2]!);
    }
    expect(maxBend).toBeGreaterThan(0.1);
  });
});
