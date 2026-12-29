import { expect, it } from 'vitest';
import { A, N, currents, eastOf, meanWind, readAt } from '../../../src/photometric/body/living/globe';
import { globeOf } from '../../../src/photometric/body/living/relief';
import { WORLDS } from '../../../src/photometric/body/living/record';
import { broad, large } from '../../../src/photometric/body/living/globe';
import { add, cross, scale, unit } from '../../../src/photometric/body/land/noise';
import { direction } from '../../../src/photometric/body/land/cube';
import type { V3 } from '../../../src/photometric/body/light';

const P = WORLDS.wet, mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const at = (lat: number, lon: number): V3 => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
/** Heights of a world with one strip of land from pole to pole, 30 degrees wide, on the grid of the slow map. */
const strip = () => { const w = N + 1, h = new Float32Array(6 * w * w); for (let i = 0; i < h.length; i++) { const f = Math.floor(i / (w * w)), r = i - f * w * w, d = direction(f, 2 * (r % w) / N - 1, 2 * Math.floor(r / w) / N - 1); h[i] = Math.abs(Math.atan2(d[1], d[0])) < Math.PI / 12 ? 400 : -3000; } return h; };

it('the sea is warm east of land and cold west of it, in both halves; the other way about near the poles; far from land, and on a world that hardly turns, there are no currents', () => {
  const h = strip();
  for (const s of [1, -1]) {
    expect(currents(P, h, at(25 * s, 20))).toBeGreaterThan(1.5); expect(currents(P, h, at(25 * s, -20))).toBeLessThan(-2.5);
    expect(currents(P, h, at(62 * s, -22))).toBeGreaterThan(1); expect(currents(P, h, at(62 * s, 22))).toBeLessThan(-1);
    expect(Math.abs(currents(P, h, at(25 * s, 150)))).toBeLessThan(0.05);
  }
  expect(currents({ ...P, day: 200 * 86164 }, h, at(25, 20))).toBe(0);
});
it('more rain and cloud on slopes that face the wind than behind them, and low decks where the sea is cold', () => {
  const g = globeOf(P, 6.2e6), high = (d: V3) => Math.max(broad(large(P, d), g.shore, P), 0), face = { rain: [] as number[], cloud: [] as number[] }, lee = { rain: [] as number[], cloud: [] as number[] };
  for (let i = 0; i < 20000; i++) {
    const z = 0.8 * (1 - (2 * i + 1) / 20000), a = 2.399963 * i, r = Math.sqrt(1 - z * z), d: V3 = [r * Math.cos(a), r * Math.sin(a), z]; if (high(d) < 200) continue;
    const [e, v] = meanWind(P, d), E = eastOf(d), M = cross(d, E), up = high(d) - high(unit(add(d, add(scale(E, -0.0069 * e), scale(M, -0.0069 * v))))), to = up > 700 ? face : up < -700 ? lee : null;
    if (to) { to.rain.push(readAt(g.rain, A, d)); to.cloud.push(readAt(g.heaps, A, d) + readAt(g.decks, A, d)); }
  }
  expect(Math.min(face.rain.length, lee.rain.length)).toBeGreaterThan(100);
  expect(mean(face.rain)).toBeGreaterThan(1.5 * mean(lee.rain)); expect(mean(face.cloud)).toBeGreaterThan(1.2 * mean(lee.cloud));
});
