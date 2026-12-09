/**
 * A barred spiral's bar, arms and bulge are one system (`barEnds`, ADR 0129): the bar's end hooks
 * toward the arm it feeds, the arm starts at that tip and turns off it without a kink, the bulge is
 * a fifth or more of the bar and elongated along it, and the bar stays far denser than its disc.
 */
import { writeFileSync } from 'node:fs';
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
import { armPhaseCpu } from '../../src/model/curves';
import { GalaxyFlag } from '../../src/model/galaxy';
import { dustLanes } from '../../src/model/lanes';
import { buildScene } from '../../src/model/scene';
import { makeVariation } from '../../src/model/variation';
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

  it('has no density step where the arm leaves the bar: arm root within 1.5x of the bar end', () => {
    const log: string[] = [];
    const ratios: number[] = [];
    for (const seed of SEEDS) {
      const { G, bl } = scene(seed, 1);
      const { f32, u32, n } = runStipple(G);
      const g = G.g;
      for (const k of [0, 1]) {
        const s = k === 0 ? 1 : -1;
        const barEnd = [s * 0.9 * bl, s * barHook(0.9) * bl] as const;
        // points along the arm from its start at the tip, by length (the arm leaves near tangent,
        // so its length runs well ahead of its radius)
        const at = (R: number) => {
          const th = armPhase(G, R, k) + Math.PI * k;
          return [R * Math.cos(th), R * Math.sin(th)] as const;
        };
        const along = (s: number) => {
          let Ra = g.arm_r0;
          let len = 0;
          while (len < s * bl) {
            const [x0, y0] = at(Ra);
            const [x1, y1] = at(Ra + 1e-4);
            len += Math.hypot(x1 - x0, y1 - y0);
            Ra += 1e-4;
          }
          return at(Ra);
        };
        const rad = 0.08 * bl;
        const count = (c: readonly [number, number]) => {
          let m = 0;
          for (let i = 0; i < n; i++) {
            if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
            if (Math.abs(f32[i * 8 + 2] ?? 0) > 0.25 * bl) continue;
            const x = f32[i * 8] ?? 0;
            const y = f32[i * 8 + 1] ?? 0;
            if (Math.hypot(x - c[0], y - c[1]) < rad) m++;
          }
          return m;
        };
        const nb = count(barEnd);
        const na = count(along(0.1));
        const n2 = count(along(0.2));
        const n4 = count(along(0.4));
        const ratio = Math.max(nb, na) / Math.max(1, Math.min(nb, na));
        log.push(
          `seed ${String(seed)} arm ${String(k)}: bar end ${String(nb)}, arm at 0.1/0.2/0.4 bl ${[na, n2, n4].join('/')}, ratio ${ratio.toFixed(2)}`,
        );
        ratios.push(ratio);
        // the root fades outward into the arm's own density
        expect(n4).toBeLessThan(na);
      }
    }
    writeFileSync('$TMP/claude-501/probe/join.txt', log.join('\n'));
    for (const ratio of ratios) expect(ratio).toBeLessThan(1.5);
  });
  it('runs the bar dust lane over its tip into the arm inner lane without a gap', () => {
    const log: string[] = [];
    for (const seed of SEEDS) {
      const P = presetParams('Barred spiral', seed, { ...PAGE, barEnds: 1, incl: 20 });
      const V = makeVariation(P, META);
      const bl = barLenOf(P);
      const pts = dustLanes(P, V, undefined, P.incl).pts.map((p) => [p[0], p[1]] as const);
      const link = 0.12 * bl;
      for (const k of [0, 1]) {
        const sg = k === 0 ? 1 : -1;
        // from the lane on the bar's leading edge at 0.88 of its length, where it is whole …
        const from = pts.findIndex(
          ([x, y]) => Math.abs(x - sg * 0.88 * bl) < 0.012 * bl && Math.abs(y) < 0.3 * bl,
        );
        expect(from).toBeGreaterThanOrEqual(0);
        // … through every lane point linked to it …
        const seen = new Set([from]);
        const queue = [from];
        while (queue.length) {
          const [x, y] = pts[queue.pop() ?? 0] ?? [0, 0];
          pts.forEach(([u, v], j) => {
            if (!seen.has(j) && Math.hypot(u - x, v - y) < link) {
              seen.add(j);
              queue.push(j);
            }
          });
        }
        // … to the arm's inner lane 0.25 out past the bar's tip
        const R = BAR_TIP_R * bl + 0.25;
        const th = armPhaseCpu(P, V, R, k) + Math.PI * k + 0.12;
        const reach = [...seen].some((j) => {
          const [u, v] = pts[j] ?? [0, 0];
          return Math.hypot(u - R * Math.cos(th), v - R * Math.sin(th)) < 0.1 * bl;
        });
        log.push(
          `seed ${String(seed)} arm ${String(k)}: linked ${String(seen.size)} lane points, reaches the arm ${String(reach)}`,
        );
        expect(reach).toBe(true);
      }
    }
    writeFileSync('$TMP/claude-501/probe/lanejoin.txt', log.join('\n'));
  });
});
