/**
 * Two lens planes (`lens2R`, ADR 0105): a ray is traced through the first plane, then the second.
 * The oracle is the multi-plane lens equation in f64, written out here from the distances
 * (D_ls / D_s, with the camera at CAM_D from the lens plane and the second plane `lens2Z` behind
 * it); the kernel carries the same trace in f32 inside `sky_deflect`.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { lensCounter, lensDepthK, lensImage } from '../../src/fallback/kernels/lens-sky';
import {
  CAM_D,
  FAR_Z,
  deflection,
  lensModel,
  skyLens,
  stackHalo,
  type LensModel,
} from '../../src/sim/lens';
import { cameraOf, PLATE } from '../../src/view/camera';

const STACK = { lensField: 1, lens2R: 0.8, lens2X: 0.5, lens2Y: 0.2, lens2Z: 80 };

function setup(extra: Record<string, number> = STACK) {
  const P = presetParams('Lens: Einstein ring', 7, extra);
  const L = skyLens(P, cameraOf(P));
  if (!L) throw new Error('no lens');
  return { P, L };
}

/** a plate point in lens units, the way `lens_beta` and `lens_place` turn them */
const toLens = (L: { cos: number; sin: number; scale: number }, x: number, y: number) => {
  const dx = (x - PLATE / 2) / L.scale;
  const dy = (y - PLATE / 2) / L.scale;
  return [dx * L.cos + dy * L.sin, -dx * L.sin + dy * L.cos] as const;
};

/** β of the image θ through both planes, for a source at view depth z, in f64 */
function betaOf(P: ReturnType<typeof setup>['P'], theta: readonly [number, number], z: number) {
  const M1 = lensModel(P, 1.3);
  const M2: LensModel = { halos: [stackHalo(P)], g: 0, c2: 1, s2: 0, f: 1.3 };
  const sFar = FAR_Z / (CAM_D + FAR_Z);
  const ds = CAM_D - z;
  const dB = CAM_D + P.lens2Z;
  const s1 = Math.max(0, (ds - CAM_D) / ds) / sFar;
  const a1 = deflection(M1, theta[0], theta[1]);
  if (!(ds > dB)) return [theta[0] - s1 * a1[0], theta[1] - s1 * a1[1]] as const;
  // the ray at the second plane: carried by the first plane's bend for a source at infinity
  const prop = (dB - CAM_D) / dB;
  const xb = [theta[0] - (prop * a1[0]) / sFar, theta[1] - (prop * a1[1]) / sFar] as const;
  const a2 = deflection(M2, xb[0], xb[1]);
  const s2 = (ds - dB) / ds / ((FAR_Z - P.lens2Z) / (CAM_D + FAR_Z));
  return [theta[0] - s1 * a1[0] - s2 * a2[0], theta[1] - s1 * a1[1] - s2 * a2[1]] as const;
}

describe('the second lens plane (ADR 0105)', () => {
  it('is absent unless lens2R is set, and the lens is then the single plane it was', () => {
    const { L } = setup({ lensField: 1 });
    expect(L.desc2).toBeUndefined();
    expect(setup().L.desc2).toBeDefined();
  });

  it('leaves a source in front of the second plane to the first plane alone', () => {
    const one = setup({ lensField: 1 }).L;
    const two = setup().L;
    // z = -40 is 70 from the camera, short of the second plane at 110
    const k = lensDepthK(-40);
    for (const [dx, dy] of [
      [120, 10],
      [-60, 90],
      [30, -20],
    ] as const) {
      const a = lensImage(one, PLATE / 2 + dx, PLATE / 2 + dy, false, k);
      const b = lensImage(two, PLATE / 2 + dx, PLATE / 2 + dy, false, k);
      expect(b.x).toBe(a.x);
      expect(b.y).toBe(a.y);
    }
  });

  it('puts a source behind both planes where the multi-plane lens equation says', () => {
    const { P, L } = setup();
    const z = -150;
    const k = lensDepthK(z);
    let worst = 0;
    for (const [dx, dy] of [
      [120, 10],
      [-80, 70],
      [40, -110],
      [200, 150],
    ] as const) {
      const sx = PLATE / 2 + dx;
      const sy = PLATE / 2 + dy;
      const im = lensImage(L, sx, sy, false, k);
      const th = toLens(L, im.x, im.y);
      const want = toLens(L, sx, sy);
      const got = betaOf(P, th, z);
      worst = Math.max(worst, Math.hypot(got[0] - want[0], got[1] - want[1]));
    }
    expect(worst).toBeLessThan(5e-3);
  });

  it('moves a far source off where the first plane alone would put it', () => {
    const one = setup({ lensField: 1 }).L;
    const two = setup().L;
    const k = lensDepthK(-200);
    const a = lensImage(one, PLATE / 2 + 120, PLATE / 2 + 10, false, k);
    const b = lensImage(two, PLATE / 2 + 120, PLATE / 2 + 10, false, k);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(3);
  });

  it('feels the second plane more the farther behind it a source lies', () => {
    const one = setup({ lensField: 1 }).L;
    const two = setup().L;
    const off = (z: number) => {
      const a = lensImage(one, PLATE / 2 + 120, PLATE / 2 + 10, false, lensDepthK(z));
      const b = lensImage(two, PLATE / 2 + 120, PLATE / 2 + 10, false, lensDepthK(z));
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    // the second plane is 80 behind the lens plane: a source at -60 lies in front of it
    expect(off(-60)).toBe(0);
    expect(off(-95)).toBeGreaterThan(0);
    expect(off(-120)).toBeGreaterThan(off(-95));
    expect(off(-230)).toBeGreaterThan(off(-120));
  });

  it('finds a counter-image whose lens equation holds through both planes', () => {
    const { P, L } = setup();
    const z = -220;
    const k = lensDepthK(z);
    let found = 0;
    for (const [dx, dy] of [
      [10, 4],
      [30, -10],
      [-20, 25],
      [50, 40],
    ] as const) {
      const sx = PLATE / 2 + dx;
      const sy = PLATE / 2 + dy;
      const c = lensCounter(L, sx, sy, false, k);
      if (!c) continue;
      found++;
      const th = toLens(L, c.x, c.y);
      const want = toLens(L, sx, sy);
      const got = betaOf(P, th, z);
      expect(Math.hypot(got[0] - want[0], got[1] - want[1])).toBeLessThan(6e-3);
    }
    expect(found).toBeGreaterThan(0);
  });
});
