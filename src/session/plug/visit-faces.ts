import type { UniverseChanges } from '../../names/change/updates';
import { savingFor } from '../saving/registry';
import { noteFault } from '../../core/workers/spawn';
import { ARMS } from '../../makers/cosmos/galaxy/physics/gas/flow/arms/response';
import type { UniverseAsked } from '../../universe/address/faces';
import { plugs, type ToolPlug } from './cards';
import { facesFor } from './faces';

// source: OURS, the page cannot stand still for a file as a worker does, so it has the one that the laws of a galaxy read before any face is opened
export async function pageFaces() {
  const arms = await ARMS.soon();
  if (!arms.ok) noteFault('The gas of spiral arms could not be read', arms.error.message);
  return visitFaces();
}

export function visitFaces() {
  let held: { store: UniverseChanges; key: string; value: ReturnType<typeof open> } | undefined;
  return (universe: UniverseAsked, store: UniverseChanges) => {
    const key = JSON.stringify(universe);
    if (held?.store !== store || held.key !== key) held = { store, key, value: open(universe, store) };
    return held.value;
  };
}

function open(universe: UniverseAsked, store: UniverseChanges) {
  const saving = savingFor(store, plugs);
  const cards: readonly ToolPlug[] = plugs.map(plug => plug.id === saving.plug.id ? { ...plug, gives: saving.plug.gives } : plug);
  return { universe, cards, take: facesFor(cards, universe), change: saving.change };
}
