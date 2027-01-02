import { expect, it } from 'vitest';
import { livingMatter, LIVE, type LivingMatter } from '../../../../../../src/makers/land/planet-sites/living/ground/soils';
import type { Forming, LivingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';

const n = 4, corners = 6 * (n + 1) ** 2;
const ground = (shut: number): Forming => ({ planet: WORLDS.wet, radiusM: 6.2e6, globe: { shore: 0, crust: { n } as NonNullable<Forming['globe']['crust']>, shut: new Uint8Array(corners).fill(shut) } });
const lowGround = { x0: 0, y0: 0, nx: 1, ny: 1, h: Float64Array.of(0.5), lost: Float32Array.of(0), rubble: Float32Array.of(0), water: Float32Array.of(0), warm: Float32Array.of(288), rain: Float32Array.of(1), damp: Float32Array.of(0), crest: Float32Array.of(0) } as unknown as LivingSheet;
const matterOf = (shut: number) => {
  const out: LivingMatter = { share: new Float64Array(LIVE.length), loose: 0, cover: [0, 0, 0, 0] };
  livingMatter(ground(shut), [0.6, 0.48, 0.64], lowGround, 0, [0, 0, 0], 100, out);
  return out;
};

it('lays beach sand and the wet of the swash only where the sea reaches, and not on the floor of a hollow shut from it', () => {
  const sand = LIVE.indexOf('sandstone'), shore = matterOf(0), hollow = matterOf(1);
  expect(shore.share[sand]).toBeGreaterThan(0.8);
  expect(shore.wet).toBe(1);
  expect(hollow.share[sand]).toBeLessThan(0.3);
  expect(hollow.wet).toBeLessThan(0.5);
});
