import { failed, succeeded, type Result } from '../../core/result';
import type { BareSession } from '../../session/index';
import { saysOfSave } from '../../names/saving/fault';
import { savesOf } from '../../ui/saving/door';
import { takeSave } from '../../ui/saving/saves';
import { madeFromSave } from '../../ui/universe/list';

// source: session/saving/kept-changes.ts, what a save without a name is called while it is looked at
const UNNAMED = 'Save';

// source: the coordinator, 2 January 2027, changes that came with a link are looked at, and become a save of one's own only where their visitor asks for it
export async function keepWhatCame(session: BareSession): Promise<Result<string, { readonly kind: 'not kept'; readonly message: string }>> {
  const world = savesOf.get(session), changes = await session.keeping(), { store } = changes;
  if (!world || store.looking === null) return failed({ kind: 'not kept', message: 'Nothing came with a link here' });
  const save = { ...changes.save(), ...store.visible(), ...store.looking !== UNNAMED && { name: store.looking } };
  const taken = await takeSave(world, { save, made: madeFromSave(save), refused: 0, newerWorld: false });
  if (!taken.ok) return failed({ kind: 'not kept', message: saysOfSave(taken.error) });
  store.unlook();
  world.stand(taken.value.id);
  // source: OURS, the address names the save from now on, or the page loaded again would bring the link once more
  globalThis.history?.replaceState(null, '', '?save=' + taken.value.id);
  session.changesMoved();
  return succeeded(taken.value.name);
}
