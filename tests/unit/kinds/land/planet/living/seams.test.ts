import { expect, it } from 'vitest';
import { CLIMATE_SIDE, broad, large, readAt } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { column, weatherMap, whirls } from '../../../../../../src/kinds/land/planet/living/air/weather';
import { MAP } from '../../../../../../src/engine/render/worlds/weather-files';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';

const P = WORLDS.wet, g = globeOf(P, 6.2e6), unit = (v: Vector3): Vector3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
it('nothing in the maps jumps at the edges of the cube, nor anywhere else', () => {
  const worst: Record<string, number> = {}, note = (k: string, x: number) => { worst[k] = Math.max(worst[k] ?? 0, x); }, W = whirls(P, g, 0), a = new Float32Array(12), b = new Float32Array(12);
  const pairs: [Vector3, Vector3][] = [];
  for (let i = 0; i < 1200; i++) { const t = -1 + 2 * (i % 100) / 99, s = i % 2 ? 1 : -1, r = i % 4 > 1 ? 1 : -1, e = 1e-5, k = i % 3, p: Vector3 = [0, 0, 0], q: Vector3 = [0, 0, 0]; p[k] = q[k] = t; p[(k + 1) % 3] = s; q[(k + 1) % 3] = s * (1 - e); p[(k + 2) % 3] = r * (1 - e); q[(k + 2) % 3] = r; pairs.push([unit(p), unit(q)]); }
  for (let i = 0; i < 4000; i++) { const z = 1 - (2 * i + 1) / 4000, w = 2.399963 * i, r = Math.sqrt(1 - z * z), p: Vector3 = [r * Math.cos(w), r * Math.sin(w), z]; pairs.push([p, unit([p[0] + 1e-5, p[1], p[2] - 1e-5])]); }
  for (const w of W) for (let i = 0; i < 40; i++) { const a = i * 0.157, at = (r: number): Vector3 => unit([0, 1, 2].map(k => w.at[k]! * Math.sqrt(Math.max(1 - (r * w.wide) ** 2, 0)) + r * w.wide * (Math.cos(a) * w.e[k]! + Math.sin(a) * w.n[k]!)) as Vector3); if (3.2 * w.wide < 0.95) pairs.push([at(3.19999), at(3.20001)]); }
  for (const [p, q] of pairs) {
    for (const k of ['warmth', 'rain', 'heaps', 'decks', 'high', 'east', 'north'] as const) note(k, Math.abs(readAt(g[k], CLIMATE_SIDE, p) - readAt(g[k], CLIMATE_SIDE, q)));
    note('height', Math.abs(broad(large(P, p), g.shore, P) - broad(large(P, q), g.shore, P)));
    column(P, g, W, p, 6, 6200, 0, a, 0); column(P, g, W, q, 6, 6200, 0, b, 0);
    for (const k of [2, 5, 8]) note('cloud ' + k, Math.abs(a[k]! - b[k]!));
    const near = unit([0, 1, 2].map(k => p[k]! + 0.1 * (q[k]! - p[k]!)) as Vector3); column(P, g, W, near, 6, 6200, 0, b, 0); for (const k of [2, 5, 8]) note('jump ' + k, Math.abs(a[k]! - b[k]!));
  }
  expect(worst.warmth).toBeLessThan(0.05); expect(worst.rain).toBeLessThan(0.05); for (const k of ['heaps', 'decks', 'high']) expect(worst[k], k).toBeLessThan(0.01);
  expect(worst.height).toBeLessThan(45); for (const k of [2, 5, 8]) { expect(worst['cloud ' + k], 'cloud ' + k).toBeLessThan(0.8); expect(worst['jump ' + k], 'jump ' + k).toBeLessThan(0.1); }
  const m = weatherMap(P, g); expect(m.length).toBe(MAP[0] * MAP[1] * 8);
});
