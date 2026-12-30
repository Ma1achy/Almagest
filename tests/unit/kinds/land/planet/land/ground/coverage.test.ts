import { expect, it } from 'vitest';
import { DRY } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { groundStatsCode } from '../../../../../../../src/engine/render/matter/surface/ground';
import { groundProbe, MARS } from './matter';

it('inverts the packed clast area to better than one page cover code without shading the reflectance', () => {
  const { run } = groundProbe(DRY, MARS);
  const n = 192;
  const error = run(n, [0, 0, 0, 0], `
    let cover = f32(i) / 255.0;
    out[o] = abs(pebbleCover(pebble_layer(cover, 1u).own[2]) - cover);`, 1);
  expect(Math.max(...error)).toBeLessThan(1 / 255);
  expect(groundStatsCode()).not.toContain('m.open / mean.open');
});
