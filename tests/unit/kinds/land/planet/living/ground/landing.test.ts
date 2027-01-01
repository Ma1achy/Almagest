import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { FieldSource } from '../../../../../../../src/search/field/site';
import { fieldNode, livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { deepTile } from '../../../../../../../src/makers/land/planet-sites/living/ground/deep';
import { growthOf } from '../../../../../../../src/makers/life/flora/sites/grown';
import { planetPlan } from '../../../../../../../src/kinds/land/planet/requests';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { farWood } from '../../../../../../../src/kinds/life/forest-canopy/world';
import { tree } from '../../../../../../../src/kinds/life/tree/world';
import { herb } from '../../../../../../../src/kinds/life/herb/world';
import { Fields } from '../../../../../../../src/engine/run/fields/index';
import { placing } from '../../../../../../../src/engine/run/things/place';
import { direction, finestLevel, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { len } from '../../../../../../../src/core/math/vec';
import { steep } from '../../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../../../src/universe/rows';
import { BANK_LEVEL, CHANNEL_LEVEL, incisedBank } from './river-site';

const catalogue = new FieldSource(1);

it('shares exact crust samples and rules out submerged plants before opening growth tiles', () => {
  const galaxy = { level: 10, cell: [35, -9, -16] as [number, number, number], path: [0] };
  const host = catalogue.host({ galaxy, star: [9, 0, 1, 1, 69], body: 'A1', ticks: '0' });
  const land = host.land()!, living = host.living()!, { radiusM } = living;
  const sample = fieldNode(living, 0, 1, 16, 32);
  expect(fieldNode(living, 0, 2, 32, 64)).toBe(sample);
  // source: SHA-256 of every patch array and tally on the seed 1 A1 twin landing with eastward prograde spin.
  for (const [level, i, j, digest] of [
    [1, 0, 0, 'd82411c53b2d4b2436847083538c11d1c38c17e63ff8a148654d8eedd99c71a7'],
    [9, 213, 249, 'e3fe25f559a2a525a04f1c9e93e646b94e794b4873011d3ae2662bbb8c9e57b3'],
  ] as const) {
    const job = { land, radiusM, face: 0, level, i, j, side: 4 };
    const { page } = pageOf(job);
    expect(planetPlan.jobs.patch.sliceMs(job)).toBeGreaterThan(0);
    const hash = createHash('sha256');
    for (const v of Object.values(page)) if (ArrayBuffer.isView(v)) hash.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    expect(hash.digest('hex')).toBe(digest);
  }
  const { causes } = growthOf(living), frame = '10/35/-9/-16/0>9/0/1/1/69/A1/ground';
  const ground = { body: 'A1', frame, radiusM, gravity: land.gravity, seed: land.seed, land, eyeM: [0, 0, 0] };
  const jobs = placing([farWood, tree, herb]).jobs!;
  const ready = vi.spyOn(causes, 'ready'), field = vi.spyOn(Fields.prototype, 'at');
  try {
    for (const [kind, layer, level, x, y] of [[farWood, 0, 16, 25863, 31904], [tree, 2, 16, 25863, 31904], [herb, 2, 21, 827619, 1020956]] as const) {
      const cell = { frame, level, at: [0, x, y], layer };
      const data = { kind: kind.id, cell, ground, whole: true, on: ['tree'], settings: { amount: 1, sorts: 'oak' } };
      field.mockClear();
      const count = jobs.tally!.run(data);
      expect(field, 'Defer the origin until a plant needs it').not.toHaveBeenCalled();
      expect(createHash('sha256').update(JSON.stringify(count)).digest('hex')).toBe('450cb47331527c20b4c72b001b2bc01a3384315143f08bc7eb840e7ef93c59ce');
      if (kind !== herb) expect(jobs.cell!.run(data)).toEqual({ items: [] });
    }
    expect(ready, 'Rule out a wholly submerged tile before preparing a forest').not.toHaveBeenCalled();
  } finally { field.mockRestore(); ready.mockRestore(); }
  expect(deepTile(living, 0, causes.level, 6465, 7976)).toBe(true);
  const basins = living.globe.basins!;
  const shut = { ...living.globe, basins: { ...basins, at: basins.at.slice().fill(1) } };
  expect(deepTile({ ...living, globe: shut }, 0, causes.level, 6465, 7976)).toBe(false);
}, 60000);

it('descends to an incised bank of the seed one catalogue river and meets the ground used by feet', () => {
  // source: search/field/catalogue, planted sea world at tick zero
  const galaxy = { level: 10, cell: [35, -9, -16] as [number, number, number], path: [0] };
  const host = catalogue.host({ galaxy, star: [12, 0, 0, 0, 11], body: 'A5', ticks: '0' });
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
