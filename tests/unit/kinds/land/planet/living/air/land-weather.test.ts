import { expect, it } from 'vitest';
import { CLIMATE_SIDE, eastOf, readAt } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { broad, large } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { add, cross, scale, unit } from '../../../../../../../src/makers/land/terrain-processes/noise';
import type { Vector3 } from '../../../../../../../src/core/physics/light/sunlight';

const P = WORLDS.wet, mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
it('more rain and cloud on slopes that face the wind than behind them', () => {
  const g = globeOf(P, 6.2e6), high = (d: Vector3) => Math.max(broad(large(P, d), g.shore, P), 0), face = { rain: [] as number[], cloud: [] as number[] }, lee = { rain: [] as number[], cloud: [] as number[] };
  for (let i = 0; i < 20000; i++) {
    const z = 0.8 * (1 - (2 * i + 1) / 20000), a = 2.399963 * i, r = Math.sqrt(1 - z * z), d: Vector3 = [r * Math.cos(a), r * Math.sin(a), z]; if (high(d) < 200) continue;
    const e = readAt(g.east, CLIMATE_SIDE, d), v = readAt(g.north, CLIMATE_SIDE, d), E = eastOf(d), M = cross(d, E), up = high(d) - high(unit(add(d, add(scale(E, -0.0069 * e), scale(M, -0.0069 * v))))), to = up > 700 ? face : up < -700 ? lee : null;
    if (to) { to.rain.push(readAt(g.rain, CLIMATE_SIDE, d)); to.cloud.push(readAt(g.heaps, CLIMATE_SIDE, d) + readAt(g.decks, CLIMATE_SIDE, d)); }
  }
  expect(Math.min(face.rain.length, lee.rain.length)).toBeGreaterThan(100);
  expect(mean(face.rain)).toBeGreaterThan(1.5 * mean(lee.rain)); expect(mean(face.cloud)).toBeGreaterThan(1.2 * mean(lee.cloud));
});
