import { expect, it, vi } from 'vitest';
import { NONE } from '../../../../src/universe/common';
import { HOME } from '../../../../src/universe/address/home';
import { galaxyAddrKey } from '../../../../src/names/change/address';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { addressedFieldService } from '../../../../src/search/field/service';
import { fieldTable } from '../../../../src/search/fields';
import { valueOf } from '../../names/value';

const planted = vi.hoisted(() => ({
  id: 'field-proof', name: 'Field proof', ticket: 'fields', reads: ['changes'],
  fields: { open: async () => [{
    id: 'galaxy.fieldProof', name: 'Field proof', unit: 'm', scale: 'galaxy', shape: 'disc',
    family: 'physics', range: 'sample', colour: 'linear', finest: 'disc', cost: 'one read',
    state: 'used', source: 'test', reads: [],
    from: async (asked: { address: string; moment: bigint }, take: import('../../../../src/universe/address/faces').Take) => {
      const changes = await take('changes');
      if (!changes.ok) return changes;
      const read = await changes.value.of(asked);
      if (!read.ok) return read;
      const length = Number(read.value.value('name'));
      return { ok: true, value: () => length + Number(asked.moment) };
    },
  }] },
}));

vi.mock('../../../../src/core/plugs/cards', async original => ({
  plugCards: [...(await original<typeof import('../../../../src/core/plugs/cards')>()).plugCards, planted],
}));

it('opens a face-only field at the sampled place and date and reads its latest edit', async () => {
  const seed = 17, store = new UniverseChanges({ seed }), field = 'galaxy.fieldProof';
  const sample = addressedFieldService(store);
  const at = { seed, galaxy: HOME, ticks: '23', how: NONE };
  const request = { address: at, field, view: { side: 2, halfKpc: 1, pointer: { discKpc: [0, 0, 0] as [number, number, number] } } };
  store.set({ galaxy: HOME }, 'name', '32');
  const page = valueOf(await sample(request));
  expect([...page.values]).toEqual([55, 55, 55, 55]);
  expect(page.pointer).toMatchObject({ value: 55, address: { galaxy: HOME, ticks: '23' } });
  store.set({ galaxy: HOME }, 'name', '40');
  expect([...valueOf(await sample(request)).values]).toEqual([63, 63, 63, 63]);
  expect(galaxyAddrKey(HOME)).toBe('10/273/448/247/0');
  expect(fieldTable.find(row => row.id === field)).not.toHaveProperty('from');
});

it('keeps field requests on their own edit revision when worker messages overlap', async () => {
  const { serveSearch } = await import('../../../../src/search/service');
  const post = vi.fn(), answer = serveSearch(post), seed = 17;
  const request = { address: { seed, galaxy: HOME, ticks: '23' }, field: 'galaxy.fieldProof', view: { side: 2, halfKpc: 1 } };
  const saved = new UniverseChanges({ seed });
  saved.set({ galaxy: HOME }, 'name', '32');
  const first = saved.folded().changes;
  saved.set({ galaxy: HOME }, 'name', '40');
  await answer({ do: 'open', seed });
  await Promise.all([
    answer({ do: 'changes', records: first, tiles: [] }),
    answer({ do: 'field', id: 1, request }),
    answer({ do: 'changes', records: saved.folded().changes, tiles: [] }),
    answer({ do: 'field', id: 2, request }),
  ]);
  expect(post.mock.calls.map(([reply]) => [reply.id, ...reply.page.values])).toEqual([
    [1, 55, 55, 55, 55], [2, 63, 63, 63, 63],
  ]);
});
