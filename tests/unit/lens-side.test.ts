/**
 * The side images of a lensed deep-field dot (`lensAuto`, ADR 0120): extra roots of the lens
 * equation on the cross at right angles to the primary and counter pair, checked against the
 * f64 lens equation, and the slot accounting that holds them.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { lensDepthK, lensImage, lensSide } from '../../src/fallback/kernels/lens-sky';
import { SKY_LENS_EXTRA, SKY_LENS_SIDE } from '../../src/model/sky';
import { deflection, lensModel, skyLens } from '../../src/sim/lens';
import { cameraOf, PLATE } from '../../src/view/camera';

const setup = (extra: Record<string, number> = {}) => {
  const P = presetParams('Lens: a quad', 7, { lensField: 1, lensAuto: 1, ...extra });
  const L = skyLens(P, cameraOf(P));
  if (!L) throw new Error('no lens');
  return { P, L };
};
const K = lensDepthK(-240);
const near = [
  [4, 2],
  [-6, 3],
  [8, -5],
  [-3, -7],
  [10, 6],
  [-9, 1],
] as const;

describe('lensSide', () => {
  it('finds roots of the lens equation, apart from the primary image', () => {
    const { P, L } = setup();
    const M = lensModel(P, 1.3);
    let found = 0;
    for (const [dx, dy] of near)
      for (const which of [0, 1] as const) {
        const s = lensSide(L, PLATE / 2 + dx, PLATE / 2 + dy, which, false, K);
        if (!s) continue;
        found++;
        const tx = ((s.x - PLATE / 2) / L.scale) * L.cos + ((s.y - PLATE / 2) / L.scale) * L.sin;
        const ty = -((s.x - PLATE / 2) / L.scale) * L.sin + ((s.y - PLATE / 2) / L.scale) * L.cos;
        const bx = (dx / L.scale) * L.cos + (dy / L.scale) * L.sin;
        const by = -(dx / L.scale) * L.sin + (dy / L.scale) * L.cos;
        const a = deflection(M, tx, ty);
        expect(Math.hypot(tx - a[0] - bx, ty - a[1] - by)).toBeLessThan(0.02);
        const p = lensImage(L, PLATE / 2 + dx, PLATE / 2 + dy, false, K);
        expect(Math.hypot(s.x - p.x, s.y - p.y)).toBeGreaterThan(0.05 * L.scale);
      }
    expect(found).toBeGreaterThan(0);
  });

  it('has none for a source far outside the lens', () => {
    const { L } = setup();
    expect(lensSide(L, PLATE / 2 + 380, PLATE / 2 + 40, 0, false, K)).toBeNull();
    expect(lensSide(L, PLATE / 2 + 380, PLATE / 2 + 40, 1, false, K)).toBeNull();
  });

  it('puts the second side image away from the first', () => {
    const { L } = setup();
    for (const [dx, dy] of near) {
      const a = lensSide(L, PLATE / 2 + dx, PLATE / 2 + dy, 0, false, K);
      const b = lensSide(L, PLATE / 2 + dx, PLATE / 2 + dy, 1, false, K);
      if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.05 * L.scale);
    }
  });
});

describe('slots', () => {
  it('adds three blocks of dot slots under lensAuto only: two side images and the central one', () => {
    expect(SKY_LENS_SIDE).toBe(3);
    expect(2 + SKY_LENS_EXTRA + SKY_LENS_SIDE).toBe(8);
  });
});
