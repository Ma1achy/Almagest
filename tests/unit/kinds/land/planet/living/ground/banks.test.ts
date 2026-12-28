import { expect, it } from 'vitest';
import { globeOf, livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { faceOf, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { REACH, LAKE } from '../../../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import type { Vector3 } from '../../../../../../../src/core/physics/light/sunlight';

it('no river or lake stands on a wall: the ground beside them has no cliff of its own making', () => {
  const R = 6.2e6, g = globeOf(WORLDS.wet, R), w = { planet: WORLDS.wet, radiusM: R, globe: g }, level = 11, texel = texelM(R, level), steepest: number[] = [];
  let wetTexels = 0;
  const look = (d: Vector3) => {
    const { face, u, v } = faceOf(d), n = 32 * 2 ** level, s = livingSheet(w, face, level, Math.floor((u + 1) * n) - 16, Math.floor((v + 1) * n) - 16, 33, 33);
    let top = 0; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const i = y * 33 + x; if (s.water[i]! > 0.5) wetTexels++; top = Math.max(top, Math.abs(s.h[i]! - s.h[i + 1]!) / texel, Math.abs(s.h[i]! - s.h[i + 33]!) / texel); }
    steepest.push(top);
  };
  for (let i = 0; i < 120; i++) { const o = Math.floor(i * g.rivers.length / REACH / 120) * REACH; look([g.rivers[o]!, g.rivers[o + 1]!, g.rivers[o + 2]!]); const l = Math.floor(i * g.lakes.length / LAKE / 120) * LAKE; look([g.lakes[l]!, g.lakes[l + 1]!, g.lakes[l + 2]!]); }
  for (let i = 0; i < 240; i++) { const o = Math.floor(i * g.lakes.length / LAKE / 240) * LAKE, c = [g.lakes[o]!, g.lakes[o + 1]!, g.lakes[o + 2]!] as Vector3, r = g.lakes[o + 3]! / R, l = Math.hypot(c[0], c[1]) || 1, e = [-c[1] / l, c[0] / l, 0], n = [-c[2] * e[1]!, c[2] * e[0]!, c[0] * e[1]! - c[1] * e[0]!], d = c.map((x, k) => x + r * (Math.cos(2.4 * i) * e[k]! + Math.sin(2.4 * i) * n[k]!)); look(d.map(x => x / Math.hypot(...d)) as Vector3); }
  steepest.sort((a, b) => a - b);
  expect(wetTexels).toBeGreaterThan(3000);
  expect(steepest[Math.floor(steepest.length * 0.9)]!).toBeLessThan(1.6); expect(steepest[steepest.length - 1]!).toBeLessThan(2.5);
});
