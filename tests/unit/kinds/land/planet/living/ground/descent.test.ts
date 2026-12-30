import { expect, it } from 'vitest';
import { direction, finestLevel, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { len } from '../../../../../../../src/core/math/vec';
import { steep } from '../../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { FieldSource } from '../../../../../../../src/search/field/site';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../../../src/universe/rows';

it('descends to an incised bank of the seed one catalogue river and meets the ground used by feet', () => {
  // source: search/field/catalogue, first planted sea world at tick zero, reach 3477
  const galaxy = { level: 10, cell: [35, -9, -16] as [number, number, number], path: [0] };
  const host = new FieldSource(1).host({ galaxy, star: [12, 0, 0, 0, 11], body: 'A5', ticks: '0' });
  expect(placeKey({ ...host.address, galaxy: keyOf(galaxy) })).toBe('10/35/-9/-16/0>12/0/0/0/11>A5');
  const living = host.living()!;
  const channel = livingSheet(living, 0, 11, 105224, 74441, 1, 1);
  expect(channel.flowM3S[0]).toBeGreaterThan(0);
  expect(channel.water[0]).toBeGreaterThan(0);
  expect(channel.incisionM[0]).toBeGreaterThan(0);
  // source: the first dry cell of the bank beside the channel, whose flow follows the climate of 10465e9c8
  const x = 13474302, y = 9530245;
  const dir = direction(0, nodeAt(18, x), nodeAt(18, y));
  for (let level = 0; level <= finestLevel(living.radiusM); level++) {
    const scale = 2 ** (level - 18), a = Math.floor(x * scale), b = Math.floor(y * scale);
    const page = livingSheet(living, 0, level, a - 1, b - 1, 3, 3);
    const sample = host.ground(direction(0, nodeAt(level, a), nodeAt(level, b)), level);
    expect(sample.fields.at('land.height', sample.point)).toBeCloseTo(page.h[4]!, 5);
    if (level !== 18) continue;
    expect(page.flowM3S[4]).toBe(0);
    expect(page.incisionM[4]).toBeGreaterThan(0);
    expect(len(steep(living, 0, level, page, 1, 1))).toBeGreaterThan(1);
    const { globe } = living;
    const dry = { ...living, globe: { ...globe, start: new Uint32Array(globe.start.length) } };
    const uncut = livingSheet(dry, 0, level, x, y, 1, 1);
    expect(uncut.h[0]! - page.h[4]!).toBeCloseTo(page.incisionM[4]!, 3);
    expect(sample.point.dir).toEqual(dir);
  }
}, 60000);
