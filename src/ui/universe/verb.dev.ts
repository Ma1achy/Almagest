import type { Result } from '../../core/result';
import { saysOfSave, type SaveFault } from '../../names/saving/fault';
import { commonIn } from '../../universe/common';
import { isUniverse } from '../../core/random/universe';
import { copySave, deleteSave, fileOfSave, newSave, renameSave, takeSave, type SaveDoors } from '../saving/saves';
import { FIRST, readFile, saveRow, type Made } from './list';
import { usage } from '../verbs.mjs';

export interface SavesFace extends SaveDoors {
  madeHere(): Made | undefined;
  keep(): Result<void, SaveFault>;
  enter(id: number): Result<{ reloads: boolean }, SaveFault>;
}

function had<T>(result: Result<T, SaveFault>): T {
  if (!result.ok) usage(saysOfSave(result.error));
  return result.value;
}

async function rows(world: SavesFace) {
  const changes = await world.changeShelf(), here = world.madeHere()?.id ?? FIRST.id;
  return Promise.all([...world.shelf.list, FIRST].map(async m => {
    const store = changes.of(m.seed, commonIn(m), m.id);
    await changes.read(store);
    const { where: _where, ...row } = saveRow(m, store);
    void _where;
    return { ...row, seed: m.seed, here: m.id === here };
  }));
}

export async function universesVerb(world: SavesFace, args: string[]): Promise<unknown> {
  const [action, at, ...words] = args;
  if (action === undefined) return { universes: await rows(world) };
  if (action === 'keep') {
    had(world.keep());
    const changes = await world.changeShelf(), m = world.madeHere() ?? FIRST;
    had(await changes.settled(changes.of(m.seed, commonIn(m), world.madeHere()?.id)));
    return { kept: world.madeHere()?.id ?? FIRST.id };
  }
  if (action === 'new') {
    const seed = Number(at);
    if (!isUniverse(seed)) usage('Use universes new SEED [name], with a seed from 1 to 2,147,483,647');
    return { id: had(await newSave(world, { name: words.join(' ').trim().slice(0, 40) || 'Universe ' + seed, seed, start: 'spiral' })).id };
  }
  if (action === 'take') {
    const read = had(readFile(args.slice(1).join(' ')));
    return { id: had(await takeSave(world, read)).id, refused: read.refused, newerWorld: read.newerWorld };
  }
  const m = at === undefined ? undefined : world.shelf.of(Number(at));
  if (!['open', 'copy', 'rename', 'delete', 'file'].includes(action)) usage('Use universes, or universes new, open, keep, copy, rename, delete, file or take');
  if (!m) usage(saysOfSave({ kind: 'no such save' }) + '. Run universes for their numbers');
  if (action === 'open') {
    had(world.keep());
    return had(world.enter(m.id));
  }
  if (action === 'file') return { file: had(await fileOfSave(world, m)) };
  if (action === 'copy') {
    if (world.madeHere()?.id === m.id) had(world.keep());
    return { id: had(await copySave(world, m, words.join(' ') || m.name + ' 2')).id };
  }
  if (m.id === FIRST.id) usage('The first universe stays as it is');
  if (action === 'rename') return { name: had(renameSave(world.shelf, m.id, words.join(' '))).name };
  had(await deleteSave(world, m.id));
  return { deleted: m.id };
}
