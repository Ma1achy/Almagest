import { expect, it } from 'vitest';
import { ledger } from '../../../../../../src/core/memory/ledger';
import { leafForms, formOf, placedSpecies } from '../../../../../../src/engine/simulate/life/tree/form';
import { foliageOf, shootsOf } from '../../../../../../src/engine/simulate/life/tree/shoots';

it('builds shoot meshes without growing a whole tree', () => {
  const before = ledger.byOwner()['forms of trees'];
  const leafy = leafForms({ species: 'oak', stand: 1, g: 10 }, 7);
  const bare = leafForms({ species: 'hawthorn', stand: 1, g: 10, bare: 0.5 }, 7);
  expect(leafy.index.length).toBeGreaterThan(0);
  expect(bare.index.length).toBeGreaterThan(0);
  expect(ledger.byOwner()['forms of trees']).toBe(before);
});

it('reuses the bare shoots for distinct tree forms of the same species', () => {
  const species = 'hawthorn', bare = 0.5;
  const foliage = foliageOf(placedSpecies(species), bare);
  const first = formOf({ species, bare, stand: 2, g: 10 });
  const second = formOf({ species, bare, stand: 3, g: 10 });
  expect(first.K).not.toBe(second.K);
  expect(first.shoots).toBe(shootsOf(foliage));
  expect(second.shoots).toBe(first.shoots);
});
