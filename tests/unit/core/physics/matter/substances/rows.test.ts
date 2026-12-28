import { expect, it } from 'vitest';
import { allStuffs, stuffRow } from '../../../../../../src/core/physics/matter/substances/face';
import { buildStuff } from '../../../../../../src/core/physics/matter/substances/tables/build';
import { LAND_ROWS, landRowSeed } from '../../../../../../src/core/physics/matter/substances/tables/land';
import { EXTRA_MINERALS, mineralSeed } from '../../../../../../src/core/physics/matter/substances/tables/minerals';

it('keeps land and mineral rows in order with their full physical properties', () => {
  const stuffs = allStuffs();
  for (const seeds of [LAND_ROWS.map(landRowSeed), EXTRA_MINERALS.map(mineralSeed)]) {
    const start = stuffRow(seeds[0]!.id)!;
    expect(stuffs.slice(start, start + seeds.length)).toEqual(seeds.map((seed, i) => buildStuff(start + i, seed)));
  }
});
