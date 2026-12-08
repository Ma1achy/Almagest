/** `lensAuto` (ADR 0115): quasar brightness follows |mu|, and the image maps stretch further. */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { lensImage } from '../../src/fallback/kernels/lens-sky';
import { quasarImages, type ImageSet } from '../../src/fallback/kernels/lens';
import { lensModel, skyLens, solverDesc } from '../../src/sim/lens';
import { cameraOf, PLATE } from '../../src/view/camera';

const set = (mus: number[]): ImageSet => ({
  n: mus.length,
  p: new Float32Array(mus.flatMap((_, i) => [1 + i * 0.5, 0.5 - i * 0.3])),
  J: new Float32Array(mus.length * 4),
  mu: new Float32Array(mus),
  tri: new Uint32Array(mus.length),
});

describe('quasar flux (ADR 0115)', () => {
  const P = presetParams('Lens: Einstein cross (quasar)', 3);
  const solver = solverDesc(lensModel(P, 1), 1, 1);
  const run = (mus: number[], nat: boolean) =>
    quasarImages(set(mus), [0, 0], solver, 0.9, nat).map((q) => q.B);

  it('changes the brightnesses with the flag on', () => {
    expect(run([6, -3, 2], true)).not.toEqual(run([6, -3, 2], false));
  });

  it('makes a bigger |mu| brighter in proportion, not as its log', () => {
    const [a, b] = run([5, 2], true);
    expect((a ?? 0) / (b ?? 1)).toBeGreaterThan(2);
    const [c, d] = run([5, 2], false);
    expect((c ?? 0) / (d ?? 1)).toBeLessThan(1.8);
  });
});

describe('the image map cap (ADR 0115)', () => {
  it('stretches a shape more near the ring than the 6.7 cap allows, and the same far off', () => {
    const grow = (auto: number) => {
      const P = presetParams('Lens: Einstein ring', 7, { lensField: 1, lensAuto: auto });
      const L = skyLens(P, cameraOf(P));
      if (!L) throw new Error('no lens');
      let best = 0;
      for (let d = 0; d < 400; d += 1) {
        const im = lensImage(L, PLATE / 2 + d, PLATE / 2 + 1);
        best = Math.max(best, Math.abs(im.m[0] * im.m[3] - im.m[1] * im.m[2]));
      }
      return { best, far: lensImage(L, PLATE / 2 + 480, PLATE / 2) };
    };
    const off = grow(0);
    const on = grow(1);
    expect(on.best).toBeGreaterThan(off.best * 1.2);
    expect(on.far.m).toEqual(off.far.m);
  });
});
