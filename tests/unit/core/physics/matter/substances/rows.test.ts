import { expect, it } from 'vitest';
import { allStuffs, stuffRow } from '../../../../../../src/core/physics/matter/substances/face';
import { buildStuff } from '../../../../../../src/core/physics/matter/substances/tables/build';
import { LAND_ROWS, landRowSeed } from '../../../../../../src/core/physics/matter/substances/tables/land';
import { EXTRA_MINERALS, mineralSeed } from '../../../../../../src/core/physics/matter/substances/tables/minerals/rows';

it('keeps land and mineral rows in order with their full physical properties', () => {
  const stuffs = allStuffs();
  for (const seeds of [LAND_ROWS.map(landRowSeed), EXTRA_MINERALS.map(mineralSeed)]) {
    const start = stuffRow(seeds[0]!.id)!;
    expect(stuffs.slice(start, start + seeds.length)).toEqual(seeds.map((seed, i) => buildStuff(start + i, seed)));
  }
});

it('uses the common leaf and cellulose compositions for all plant designs', async () => {
  const { EL_CELLULOSE, EL_LEAF } = await import('../../../../../../src/core/physics/matter/substances/tables/ingredients');
  const { PLANT_STUFF_SEEDS } = await import('../../../../../../src/core/physics/matter/substances/tables/plant');
  for (const seed of PLANT_STUFF_SEEDS) {
    expect(seed.elements, seed.id).toBe(seed.lossPerM ? EL_LEAF : EL_CELLULOSE);
  }
});

it('reads crystal dimensions in metres from the measured substance structure', async () => {
  const { grainM } = await import('../../../../../../src/core/physics/matter/substances/face');
  for (const row of allStuffs()) {
    if (row.structure.grainM.known) expect(grainM(row.id)).toBe(row.structure.grainM.value);
  }
});
