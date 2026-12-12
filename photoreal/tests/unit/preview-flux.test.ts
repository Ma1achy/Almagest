import { expect, it } from 'vitest';
import { FourArySplatHierarchy } from '../../src/photometric/lod-cache';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../src/photometric/generated/abi';
import { defaultCamera } from '../../src/rosse-core/camera';

it('returns child light to its parent under a tighter stellar subdivision budget', () => {
  const h = new FourArySplatHierarchy({
    maxLevel: 2,
    childPoolCapacity: 64,
    rSplitPx: 2,
    rFadePx: 4,
  });
  const base = new Float32Array(stride);
  base.fill(0.2, Word.scale, Word.scale + 3);
  base[Word.quat + 3] = 1;
  base[Word.log_amp] = 2;
  h.setBaseScene(base, 1, 17);
  const cam = defaultCamera(1024, 1024);
  const weights = new Float32Array(65);
  const luminosity = (x: number) => Math.log1p(Math.exp(x));
  for (const depth of [2, 1, 2]) {
    h.update(cam, weights, false, depth);
    const children = h['cpuChildPool'];
    let flux = weights[0]! * luminosity(2);
    for (let i = 1; i < weights.length; i++) {
      flux += weights[i]! * luminosity(children[(i - 1) * stride + Word.log_amp]!);
    }
    expect(weights.filter((w) => w > 0).length).toBe(4 ** depth);
    expect(flux).toBeCloseTo(luminosity(2), 5);
  }
});
