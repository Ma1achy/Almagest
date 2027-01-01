import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { FieldSource } from '../../../../../../../src/search/field/site';
import { fieldNode } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { deepTile } from '../../../../../../../src/makers/land/planet-sites/living/ground/deep';
import { growthOf } from '../../../../../../../src/makers/life/flora/sites/grown';
import { planetPlan } from '../../../../../../../src/kinds/land/planet/requests';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { farWood } from '../../../../../../../src/kinds/life/forest-canopy/world';
import { tree } from '../../../../../../../src/kinds/life/tree/world';
import { herb } from '../../../../../../../src/kinds/life/herb/world';
import { Fields } from '../../../../../../../src/engine/run/fields/index';
import { placing } from '../../../../../../../src/engine/run/things/place';

const catalogue = new FieldSource(1);

it('shares exact crust samples and rules out submerged plants before opening growth tiles', () => {
  const galaxy = { level: 10, cell: [35, -9, -16] as [number, number, number], path: [0] };
  const host = catalogue.host({ galaxy, star: [9, 0, 1, 1, 69], body: 'A1', ticks: '0' });
  const land = host.land()!, living = host.living()!, { radiusM } = living;
  const sample = fieldNode(living, 0, 1, 16, 32);
  expect(fieldNode(living, 0, 2, 32, 64)).toBe(sample);
  // source: SHA-256 of every patch array and tally on the seed 1 A1 twin landing with eastward prograde spin; of its arrays warmthK alone follows slope-warmth.ts, by which a texel nearly as wide as its hills tells little of their warm and cold side.
  for (const [level, i, j, digest] of [
    [1, 0, 0, '04e4348c7f941d93162493e92e4373ecf5e4daaced6293cc1e0aaa2cf4854b56'],
    [9, 213, 249, 'dd4acce9233aec064fba045075a87268fc10dd02c117c35bae14c428e346959d'],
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
