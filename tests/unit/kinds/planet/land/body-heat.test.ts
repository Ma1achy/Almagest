import { steps } from '../../../../../src/universe/time/clock';
import { describe, expect, it } from 'vitest';
import { COLUMNS, ROWS, STEFAN, groundHeat, type Soil, glowMap, greySoil } from '../../../../../src/kinds/planet/land/heat';
import { dayOf } from '../../../../../src/engine/worlds/light/day';
import { radiance } from '../../../../../src/core/light/planck';
import { systemFrames, twoSuns } from '../../../../../src/engine/worlds/scene';
import { convertVector } from '../../../../../src/core/camera/frames';
import { sentBack } from '../../../../../src/kinds/planet/land/page/spectra';

const day = (h: Float32Array, soils = 1, k = 0, row = (ROWS - 1) / 2) => Array.from({ length: COLUMNS }, (_, c) => h[(row * COLUMNS + c) * soils + k]!);

describe('the heat of the ground', () => {
  it('gives the Moon the days and nights that Diviner measured at its equator', () => {
    // Hayne et al. 2017: thermal inertia 55. Diviner (UCLA level 4 products): 387 to 397 K at noon, about 95 K before sunrise.
    const moon: Soil = { inertia: 55, takes: [0.88], emits: () => 0.95 };
    const T = day(groundHeat([{ sinLatitude: 0, longitude: 0, watts: 1361 }], 2 * Math.PI / (29.53 * 86400), [moon]));
    expect(Math.max(...T)).toBeGreaterThan(380); expect(Math.max(...T)).toBeLessThan(397);
    expect(Math.min(...T)).toBeGreaterThan(90); expect(Math.min(...T)).toBeLessThan(100);
  });

  it('sends out in a day what it takes, whatever a soil is made of and whatever the star', () => {
    const watts = 590, star = 3800, soils = (['dust', 'basalt'] as const).map((n): Soil => ({ inertia: n === 'dust' ? 80 : 2000, takes: [1 - sentBack(n, star)], emits: T => 1 - sentBack(n, T) }));
    const h = groundHeat([{ sinLatitude: 0, longitude: 0, watts }], 2 * Math.PI / 86164, soils);
    soils.forEach((s, k) => {
      const T = day(h, 2, k).slice(0, -1), out = T.reduce((a, t) => a + s.emits(t) * STEFAN * t ** 4 / T.length, 0);
      expect(out / (s.takes[0]! * watts / Math.PI)).toBeCloseTo(1, 1);
    });
  });

  it('keeps the evening of a turning sphere warmer than its morning', () => {
    const s = twoSuns();
    for (const id of ['world', 'moon']) {
      const x = s.spheres.find(b => b.id === id)!, suns = s.spheres.filter(b => b.albedo === undefined), day = dayOf(s, x, [suns[0]!]);
      const ground = (t: number) => systemFrames({ ...s, time: steps(t) }).solid.find(q => q.frame.id.endsWith(`/${id}`))!.ground;
      // Where the place that has noon now is after 0.3 of a day, and where it was as long before.
      const T = groundHeat(day.suns, day.spin, [greySoil(x, [suns[0]!])]), at = (t: number) => {
        const v = convertVector(convertVector(day.noon, s.frame, ground(0)), ground(t * x.spin!.periodS), s.frame), dot = (a: readonly number[]) => a.reduce((sum, y, i) => sum + y * v[i]!, 0);
        return T[(ROWS - 1) / 2 * COLUMNS + Math.round((Math.atan2(dot(day.side), dot(day.noon)) / (2 * Math.PI) + 1) % 1 * (COLUMNS - 1))]!;
      };
      expect(at(0.3)).toBeGreaterThan(at(-0.3) + 5);
    }
  });

  it('averages a wide band over the product of what a soil sends out and the Planck law', () => {
    const sent = (um: number) => um < 9 ? 0.9 : 0.1, bands = { channels: [[[8, 1], [12, 1]], [[8, 1]], [[12, 1]]] as [number, number][][], z: 0 };
    const map = glowMap(new Float32Array(ROWS * COLUMNS).fill(250), [{ share: 1, sent }], bands);
    expect(map[0]! / (0.1 * radiance(250, 8) + 0.9 * radiance(250, 12))).toBeCloseTo(1, 5);
  });

  it('takes more of a hot star than of a cool one where the ground is red', () => {
    expect(sentBack('dust', 3000)).toBeGreaterThan(sentBack('dust', 5800) + 0.05);
  });
});
