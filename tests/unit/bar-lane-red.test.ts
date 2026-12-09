/**
 * The bar lane's flank is reddened on the colour plate, and its cull grows with the tilt
 * (`barEnds`, ADR 0125): a star beside the gap is seen through its dust.
 */
import { describe, expect, it } from 'vitest';
import { barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { Cls, runStipple } from '../../src/fallback/kernels/stipple';
import { TINT_SHIFT } from '../../src/model/classes';
import { BAR_LANE_P, BAR_LANE_TILT_R, barLaneExtra, cullsUniform } from '../../src/model/ribbons';
import { buildScene } from '../../src/model/scene';
import { cameraOf } from '../../src/view/camera';
import { META } from './support/vectors';

function tints(seed: number, barEnds: number) {
  const P = presetParams('Barred spiral', seed, { barEnds, barAuto: 1, popAuto: 1 });
  const G = buildScene(P, META).galaxy;
  const bl = barLenOf(P);
  const { f32, u32, n } = runStipple(G);
  let near = 0;
  let nearRed = 0;
  let far = 0;
  let farRed = 0;
  for (let i = 0; i < n; i++) {
    const w = u32[i * 8 + 3] ?? 0;
    if ((w & 0xff) === Cls.none) continue;
    const x = f32[i * 8] ?? 0;
    const y = f32[i * 8 + 1] ?? 0;
    const z = f32[i * 8 + 2] ?? 0;
    const u = Math.abs(x) / bl;
    if (u < 0.2 || u > 0.8 || Math.abs(z) > 0.15 * bl) continue;
    const s = x < 0 ? -1 : 1;
    const d = Math.abs(y - -s * bl * (0.07 + 0.08 * u * u)) / bl;
    const tint = (w >>> TINT_SHIFT) & 0xf;
    const red = tint === 1 || tint === 2;
    // the stars seen through the lane's dust: within 0.1 of the bar's length of it, past the slit
    if (d >= 0.03 && d < 0.1) {
      near++;
      if (red) nearRed++;
    } else if (d >= 0.3) {
      far++;
      if (red) farRed++;
    }
  }
  return { near, nearRed, far, farRed };
}

describe('the bar lane flank', () => {
  it('is dust-reddened beside the gap and not away from it', () => {
    for (const seed of [3, 7, 11]) {
      const on = tints(seed, 1);
      expect(on.near).toBeGreaterThan(50);
      // the plain dots: a drawn star or a knot keeps its own ink
      expect(on.nearRed / on.near).toBeGreaterThan(0.75);
      expect(on.farRed / Math.max(1, on.far)).toBeLessThan(0.25);
      // off with the flag
      const off = tints(seed, 0);
      expect(off.nearRed / Math.max(1, off.near)).toBeLessThan(0.25);
    }
  });
});

describe('the bar lane cull in the plate', () => {
  const cull = (incl: number, barEnds = 1) => {
    const P = presetParams('Barred spiral', 7, { barEnds, barAuto: 1, incl });
    const cam = cameraOf(P);
    const R = { laneR: 8, nLane: 3, laneFirst: 0, nCarve: 0, carveW: 0, carveP: 0 } as never;
    return cullsUniform(R, cam, P, 1);
  };

  it('grows with the tilt, and is v21 with the flag off', () => {
    const face = cull(5);
    const tilt = cull(60);
    expect(tilt.lane_r2).toBeGreaterThan(face.lane_r2);
    const r = Math.sqrt(tilt.lane_r2) - 8;
    expect(r).toBeCloseTo(BAR_LANE_TILT_R * (1 - Math.cos(Math.PI / 3)), 3);
    expect(tilt.lane_p).toBeCloseTo(BAR_LANE_P, 6);
    const off = cull(60, 0);
    expect(Math.sqrt(off.lane_r2)).toBeCloseTo(8, 5);
    expect(off.lane_p).toBeCloseTo(0.7, 6);
  });

  it('adds nothing edge-on, where the midplane hatches are the lane', () => {
    const P = presetParams('Barred spiral', 7, { barEnds: 1, barAuto: 1, incl: 85 });
    expect(barLaneExtra(P, 85)).toBe(0);
    expect(barLaneExtra(P, 0)).toBe(0);
  });
});
