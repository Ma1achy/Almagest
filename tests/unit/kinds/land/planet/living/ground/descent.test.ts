import { beforeAll, expect, it } from 'vitest';
import { direction, finestLevel, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { len } from '../../../../../../../src/core/math/vec';
import { steep } from '../../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { FieldSource } from '../../../../../../../src/search/field/site';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../../../src/universe/rows';
import { BANK_LEVEL, CHANNEL_LEVEL, incisedBank } from './river-site';

// source: search/field/catalogue, planted sea world at tick zero
const galaxy = { level: 10, cell: [35, -9, -16] as [number, number, number], path: [0] };
const host = new FieldSource(1).host({ galaxy, star: [12, 0, 0, 0, 11], body: 'A5', ticks: '0' });
let living: NonNullable<ReturnType<typeof host.living>>, site: ReturnType<typeof incisedBank>;

beforeAll(() => { living = host.living()!; }, 60000);
beforeAll(() => { site = incisedBank(living); }, 60000);

it('finds an incised bank beside the seed one catalogue river, cut as deep as its page says', () => {
  expect(placeKey({ ...host.address, galaxy: keyOf(galaxy) })).toBe('10/35/-9/-16/0>12/0/0/0/11>A5');
  expect(site, 'an incised dry bank beside a generated river').toBeDefined();
  const { bank: { face, x, y }, channel: reach } = site!;
  const channel = livingSheet(living, reach.face, CHANNEL_LEVEL, reach.x, reach.y, 1, 1);
  expect(channel.flowM3S[0]).toBeGreaterThan(0);
  expect(channel.water[0]).toBeGreaterThan(0);
  expect(channel.incisionM[0]).toBeGreaterThan(0);
  const page = livingSheet(living, face, BANK_LEVEL, x - 1, y - 1, 3, 3);
  expect(page.flowM3S[4]).toBe(0);
  expect(page.incisionM[4]).toBeGreaterThan(0);
  expect(len(steep(living, face, BANK_LEVEL, page, 1, 1))).toBeGreaterThan(1);
  const { globe } = living;
  const dry = { ...living, globe: { ...globe, start: new Uint32Array(globe.start.length) } };
  const uncut = livingSheet(dry, face, BANK_LEVEL, x, y, 1, 1);
  expect(uncut.h[0]! - page.h[4]!).toBeCloseTo(page.incisionM[4]!, 3);
}, 60000);

it('descends to that bank and meets the ground used by feet', () => {
  const { face, x, y } = site!.bank;
  for (let level = 0; level <= finestLevel(living.radiusM); level++) {
    const scale = 2 ** (level - BANK_LEVEL), a = Math.floor(x * scale), b = Math.floor(y * scale);
    const page = livingSheet(living, face, level, a - 1, b - 1, 3, 3);
    const sample = host.ground(direction(face, nodeAt(level, a), nodeAt(level, b)), level);
    expect(sample.fields.at('land.height', sample.point)).toBeCloseTo(page.h[4]!, 5);
    if (level === BANK_LEVEL) expect(sample.point.dir).toEqual(direction(face, nodeAt(level, x), nodeAt(level, y)));
  }
}, 60000);
