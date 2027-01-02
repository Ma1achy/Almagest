import { expect, it, vi } from 'vitest';
import { visitFaces } from '../../../../src/session/plug/visit-faces';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { galaxyAddrKey } from '../../../../src/names/change/address';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

it('holds one face set for the visit and hears edits through it', async () => {
  const universe = { seed: 23, how: NONE }, store = new UniverseChanges({ seed: universe.seed });
  const open = visitFaces(), faces = open(universe, store);
  const door = faces.cards.find(card => card.id === 'doors')!;
  const changes = valueOf(await faces.take(door)('changes'));
  const hear = vi.fn(), stop = changes.moved?.(hear);
  const address = galaxyAddrKey(HOME), asked = { address, moment: 0n };
  store.set({ galaxy: HOME }, 'name', 'Found');
  expect(hear).toHaveBeenCalledWith([address]);
  expect(valueOf(await changes.of(asked)).value('name')).toBe('Found');
  expect(open({ ...universe }, store)).toBe(faces);
  expect(valueOf(await open(universe, store).take(door)('changes'))).toBe(changes);
  expect(open(universe, new UniverseChanges({ seed: universe.seed }))).not.toBe(faces);
  stop?.();
});
