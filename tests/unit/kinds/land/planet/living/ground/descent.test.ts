import { expect, it } from 'vitest';
import { direction, finestLevel, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { len } from '../../../../../../../src/core/math/vec';
import { steep } from '../../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { FieldSource } from '../../../../../../../src/search/field/site';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../../../src/universe/rows';
import { BANK_LEVEL, CHANNEL_LEVEL, incisedBank } from './river-site';

it('descends to an incised bank of the seed one catalogue river and meets the ground used by feet', () => {
  // source: search/field/catalogue, planted sea world at tick zero
  const galaxy = { level: 10, cell: [35, -9, -16] as [number, number, number], path: [0] };
  const host = new FieldSource(1).host({ galaxy, star: [12, 0, 0, 0, 11], body: 'A5', ticks: '0' });
  expect(placeKey({ ...host.address, galaxy: keyOf(galaxy) })).toBe('10/35/-9/-16/0>12/0/0/0/11>A5');
  const living = host.living()!;
  const site = incisedBank(living);
  expect(site, 'an incised dry bank beside a generated river').toBeDefined();
  const { bank, channel: reach } = site!;
  const channel = livingSheet(living, reach.face, CHANNEL_LEVEL, reach.x, reach.y, 1, 1);
  expect(channel.flowM3S[0]).toBeGreaterThan(0);
  expect(channel.water[0]).toBeGreaterThan(0);
  expect(channel.incisionM[0]).toBeGreaterThan(0);
  const { face, x, y } = bank;
  const dir = direction(face, nodeAt(BANK_LEVEL, x), nodeAt(BANK_LEVEL, y));
  for (let level = 0; level <= finestLevel(living.radiusM); level++) {
    const scale = 2 ** (level - BANK_LEVEL), a = Math.floor(x * scale), b = Math.floor(y * scale);
    const page = livingSheet(living, face, level, a - 1, b - 1, 3, 3);
    const sample = host.ground(direction(face, nodeAt(level, a), nodeAt(level, b)), level);
    expect(sample.fields.at('land.height', sample.point)).toBeCloseTo(page.h[4]!, 5);
    if (level !== BANK_LEVEL) continue;
    expect(page.flowM3S[4]).toBe(0);
    expect(page.incisionM[4]).toBeGreaterThan(0);
    expect(len(steep(living, face, level, page, 1, 1))).toBeGreaterThan(1);
    const { globe } = living;
    const dry = { ...living, globe: { ...globe, start: new Uint32Array(globe.start.length) } };
    const uncut = livingSheet(dry, face, level, x, y, 1, 1);
    expect(uncut.h[0]! - page.h[4]!).toBeCloseTo(page.incisionM[4]!, 3);
    expect(sample.point.dir).toEqual(dir);
  }
}, 60000);
