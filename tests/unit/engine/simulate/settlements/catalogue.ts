import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { savingFor } from '../../../../../src/session/saving/registry';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { NONE } from '../../../../../src/universe/common';

export function settlementReaders(seed: number, peoples: number) {
  const how = { ...NONE, peoples };
  const store = new UniverseChanges({ seed, recipe: how });
  return facesFor([savingFor(store, plugs).plug, ...plugs], { seed, how })({
    id: 'reader', name: 'Settlement survey', ticket: 'settlements',
    reads: ['star-tree', 'native-peoples', 'life', 'ages', 'peoples', 'minerals', 'networks', 'buildings', 'town-works', 'farmland', 'waters', 'ground', 'climate', 'world-land'],
  });
}
