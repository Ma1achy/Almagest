/**
 * A barred spiral's bar, arms and bulge are one system (`barEnds`, ADR 0129): the bar's end hooks
 * toward the arm it feeds, the arm starts at that tip and turns off it without a kink, the bulge is
 * a fifth or more of the bar and elongated along it, and the bar stays far denser than its disc.
 */
import { describe, expect, it } from 'vitest';
import {
  BAR_TIP_PHASE,
  BAR_TIP_R,
  BAR_TIP_Y,
  barHook,
  barLenOf,
  ringROf,
} from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { Cls, armPhase, runStipple } from '../../src/fallback/kernels/stipple';
import { GalaxyFlag } from '../../src/model/galaxy';
import { buildScene } from '../../src/model/scene';
import { META } from './support/vectors';

const PAGE = {
  dustAuto: 1,
  bulgeAuto: 1,
  starsAuto: 1,
  cosmicAuto: 1,
  strokesAuto: 1,
  lineWorld: 1,
  thinAuto: 1,
  armsAuto: 1,
  discAuto: 1,
  barAuto: 1,
  typeAuto: 1,
  popAuto: 1,
  depthAuto: 1,
  coreAuto: 1,
};
const SEEDS = [3, 7, 11];
const DEG = 180 / Math.PI;

const scene = (seed: number, barEnds: number) => {
  const P = presetParams('Barred spiral', seed, { ...PAGE, barEnds });
  return { P, G: buildScene(P, META).galaxy, bl: barLenOf(P) };
};

describe('the bar, arms and bulge of a barred spiral (ADR 0129)', () => {
  it('hooks the bar end toward its arm, and not without the flag', () => {
    for (const seed of SEEDS) {
      const on = scene(seed, 1);
      const off = scene(seed, 0);
      const endY = (s: ReturnType<typeof scene>, sign: number) => {
        const { f32, u32, n } = runStipple(s.G);
        let sum = 0;
        let cnt = 0;
        for (let i = 0; i < n; i++) {
          if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
          const x = (f32[i * 8] ?? 0) / s.bl;
          const y = (f32[i * 8 + 1] ?? 0) / s.bl;
          const z = (f32[i * 8 + 2] ?? 0) / s.bl;
          if (Math.abs(z) > 0.1 || x * sign < 0.93 || x * sign > 1.0 || Math.abs(y) > 0.6) continue;
          sum += y * sign;
          cnt++;
        }
        return cnt > 20 ? sum / cnt : NaN;
      };
      // the bar's end stars sit near the hook's offset at the tip (0.93–1.0 of the axis: 0.7–0.9 of the tip's)
      for (const sign of [1, -1]) {
        expect(endY(on, sign)).toBeGreaterThan(0.6 * barHook(0.96));
        expect(Math.abs(endY(off, sign))).toBeLessThan(0.1);
      }
    }
  });

  it('starts each arm at the bar tip, turning off it within 25° of the bar end', () => {
    for (const seed of SEEDS) {
      const { G, bl } = scene(seed, 1);
      const g = G.g;
      expect(g.arm_r0).toBeCloseTo(bl * BAR_TIP_R, 4);
      expect(g.flags & GalaxyFlag.barArms).not.toBe(0);
      for (const k of [0, 1]) {
        const s = k === 0 ? 1 : -1;
        const at = (R: number) => {
          const th = armPhase(G, R, k) + Math.PI * k;
          return [R * Math.cos(th), R * Math.sin(th)] as const;
        };
        const [x0, y0] = at(g.arm_r0);
        // the arm starts on the hooked tip of the bar
        expect(Math.hypot(x0 - s * bl, y0 - s * BAR_TIP_Y * bl) / bl).toBeLessThan(0.06);
        // its heading, against the bar's heading at its tip (the hook's slope)
        const [x1, y1] = at(g.arm_r0 + 0.002);
        const arm = Math.atan2((y1 - y0) * s, (x1 - x0) * s);
        const bar = Math.atan((4 * BAR_TIP_Y) / (1 - 0.7));
        // the arm leaves trailing (to the +y side of the +x end)
        const jump = Math.abs(arm - bar) * DEG;
        expect(jump).toBeLessThan(25);
        // it winds outward the way it started
        const [xa, ya] = at(g.arm_r0 + 0.6);
        expect(Math.atan2(ya * s, xa * s)).toBeGreaterThan(BAR_TIP_PHASE);
      }
    }
  });

  it('puts the inner ring at 1.0–1.3 of the bar, just outside the tip the arms leave from', () => {
    for (const seed of [3, 6, 7, 11]) {
      for (const over of [{ barEnds: 1 }, { barEnds: 0, barAuto: 1 }]) {
        const P = presetParams('Barred spiral', seed, { ...PAGE, ...over });
        const ratio = ringROf(P) / barLenOf(P);
        expect(ratio).toBeGreaterThanOrEqual(1.0);
        expect(ratio).toBeLessThanOrEqual(1.3);
        if (over.barEnds) expect(ringROf(P)).toBeGreaterThan(BAR_TIP_R * barLenOf(P));
      }
      // v21 keeps the preset's ring
      const v = presetParams('Barred spiral', seed, {});
      expect(ringROf(v)).toBe(v.ringR);
    }
  });

  it('is a bulge a fifth of the bar or more, elongated along it', () => {
    for (const seed of SEEDS) {
      const { G, bl } = scene(seed, 1);
      expect(G.g.bulge_a).toBeGreaterThanOrEqual(0.2 * bl - 1e-6);
      expect(G.g.flags & GalaxyFlag.bulgePeanut).not.toBe(0);
      expect(scene(seed, 0).G.g.bulge_a).toBeLessThan(0.2 * bl);
    }
  });

  it('keeps the bar far denser than its disc, with no hollow between bulge and bar tip', () => {
    for (const seed of SEEDS) {
      const { G, bl } = scene(seed, 1);
      const { f32, u32, n } = runStipple(G);
      let foot = 0;
      let ann = 0;
      let axis = 0;
      for (let i = 0; i < n; i++) {
        if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
        const x = f32[i * 8] ?? 0;
        const y = f32[i * 8 + 1] ?? 0;
        const z = f32[i * 8 + 2] ?? 0;
        if (Math.abs(z) > 0.25 * bl) continue;
        const R = Math.hypot(x, y);
        if (Math.abs(x) < bl && Math.abs(y) < 0.15 * bl) foot++;
        else if (R > 1.15 * bl && R < 1.75 * bl) ann++;
        if (Math.abs(x) > 0.4 * bl && Math.abs(x) < 0.9 * bl && Math.abs(y) < 0.12 * bl) axis++;
      }
      const footD = foot / (2 * bl * 0.3 * bl);
      const annD = ann / (Math.PI * (1.75 ** 2 - 1.15 ** 2) * bl * bl);
      const axisD = axis / (1.0 * bl * 0.24 * bl);
      expect(footD / annD).toBeGreaterThan(2);
      expect(axisD / annD).toBeGreaterThan(1.5);
    }
  });
});
