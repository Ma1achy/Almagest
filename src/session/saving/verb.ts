import { failed, succeeded, type Result } from '../../core/result';
import { buildSave, saveHash, saveToJson } from '../../names/saving/write';
import { UniverseChanges } from '../../names/change/updates';
import { placeParts } from '../../universe/address/place-key';
import { read as readMoment } from '../../universe/time/clock';
import { writtenSight } from '../../universe/time/sight';
import type { VerbFault } from '../plug/contract';
import { summarizeChangeList } from './changes';
import { designsInFace, designsInStore } from './designs';
import { groupedChangeEntries, openSavedChanges, revertSavingKey } from './history';
import { canonicalSavingAddress, changesOverlay, changesWhy } from './overlay';
import { routesInFace, routesInStore } from './routes';
import { describeSight, sightInFace } from './sight';
import type { SavingRequest } from './visit';

const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function askedMoment(ask: SavingRequest): Result<bigint, VerbFault> {
  if (ask.flags.moment === undefined) return succeeded(ask.moment);
  const parsed = readMoment(ask.flags.moment);
  return parsed.ok ? parsed : use(parsed.error.message);
}

export async function changesVerbAsked(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  const [action, target] = ask.args;
  const moment = askedMoment(ask);
  if (!moment.ok) return moment;
  const place = canonicalSavingAddress(ask.flags.address ?? target ?? ask.address);

  if (action === 'why') return changesWhy(ask.take, { address: place, moment: moment.value });
  if (action === 'overlay') return changesOverlay(ask.take, { address: place, moment: moment.value });
  if (action === 'sight') {
    const sight = await sightInFace(ask.take, place, moment.value);
    if (!sight.ok) return sight;
    return succeeded({ address: place, moment: String(moment.value), mode: sight.value.mode, sight: writtenSight(sight.value), words: describeSight(sight.value) });
  }
  if (action === 'routes') {
    if (ask.saving && !ask.flags.address && !target) {
      const routes = routesInStore(ask.saving.changes, undefined, moment.value);
      return routes.ok ? succeeded({ count: routes.value.length, routes: routes.value }) : routes;
    }
    if (!ask.saving && !ask.flags.address && !target && ask.flags.moment === undefined && ask.page) {
      return ask.page('changes');
    }
    const routes = await routesInFace(ask.take, place, moment.value);
    return routes.ok ? succeeded({ address: place, count: routes.value.length, routes: routes.value }) : routes;
  }
  if (action === 'designs') {
    if (ask.saving && !ask.flags.address && !target) {
      const designs = designsInStore(ask.saving.changes, undefined, moment.value);
      return designs.ok ? succeeded({ count: designs.value.length, designs: designs.value }) : designs;
    }
    if (!ask.saving && !ask.flags.address && !target && ask.flags.moment === undefined && ask.page) {
      return ask.page('changes');
    }
    const designs = await designsInFace(ask.take, place, moment.value);
    return designs.ok ? succeeded({ address: place, count: designs.value.length, designs: designs.value }) : designs;
  }
  if (action === 'open') {
    const payload = ask.args.slice(1).join(' ');
    if (!payload) return use('Give a #save= link or universe JSON to open');
    if (ask.saving?.open) return ask.saving.open(payload);
    if (ask.saving) {
      const opened = openSavedChanges(payload);
      if (!opened.ok) return use('That save link or file could not be read');
      if (opened.value.changes.universe !== ask.saving.changes.universe) {
        return use('That save is for another universe seed or recipe');
      }
      ask.saving.changes.look(opened.value.save.name ?? 'Save', opened.value.save.changes, opened.value.save.tiles);
      ask.saving.moved();
      return succeeded({ ...summarizeChangeList(ask.saving.changes), refused: opened.value.refused });
    }
    if (ask.page) return ask.page('changes');
    const opened = openSavedChanges(payload);
    if (!opened.ok) return use('That save link or file could not be read');
    return succeeded({
      preview: true,
      seed: opened.value.save.seed,
      moment: String(opened.value.save.moment),
      ...summarizeChangeList(opened.value.changes),
      refused: opened.value.refused,
    });
  }
  if (action === 'link' || action === 'file') {
    let store: UniverseChanges;
    if (ask.saving) store = ask.saving.changes;
    else if (ask.page) return ask.page('changes');
    else {
      const face = await ask.take('changes');
      if (!face.ok) return face;
      const read = await face.value.of({ address: place, moment: moment.value });
      if (!read.ok) return read;
      const parsed = placeParts(place);
      const tile = parsed.ok && parsed.value.ground
        ? read.value.tile(parsed.value.ground.face, parsed.value.ground.level, parsed.value.ground.i, parsed.value.ground.j)
        : undefined;
      store = new UniverseChanges({ seed: ask.seed, recipe: ask.how });
      store.load(read.value.records, tile ? [tile] : []);
    }
    const save = buildSave({ changes: store, moment: moment.value });
    if (action === 'link') {
      const link = saveHash(save);
      return succeeded({ link, chars: link.length });
    }
    const json = saveToJson(save);
    return succeeded({ json, bytes: json.length });
  }

  if (ask.saving) {
    const store = ask.saving.changes;
    if (action === 'keep') { store.keep(); ask.saving.moved(); return succeeded(summarizeChangeList(store)); }
    if (action === 'drop') { store.unlook(); ask.saving.moved(); return succeeded(summarizeChangeList(store)); }
    if (action === 'undo' || action === 'fly') {
      const entry = groupedChangeEntries(store)[Number(target)];
      if (target === undefined || !entry) return use('Run changes for their numbers');
      if (action === 'undo') { revertSavingKey(store, entry.key); ask.saving.moved(); return succeeded(summarizeChangeList(store)); }
      if (!ask.saving.fly) return failed({ kind: 'part-not-in-yet', what: 'flying to a change on this visit' });
      const went = await ask.saving.fly(entry.key);
      return went ? succeeded(summarizeChangeList(store)) : use('The changed place could not be reached');
    }
    if (action !== undefined && action !== 'list') {
      return use('Use changes [list|why|overlay|sight|routes|designs|link|file|open|undo|fly|keep|drop]');
    }
    return succeeded(summarizeChangeList(store));
  }

  if (ask.page) return ask.page('changes');
  if (action === undefined || action === 'list') return changesOverlay(ask.take, { address: place, moment: moment.value });
  return failed({ kind: 'part-not-in-yet', what: `changes ${action} without an active visit` });
}

export async function undoVerbAsked(ask: SavingRequest, redo: boolean): Promise<Result<unknown, VerbFault>> {
  if (ask.saving) {
    const done = redo ? ask.saving.redo() : ask.saving.undo();
    return done ? succeeded(summarizeChangeList(ask.saving.changes)) : use(`There is nothing to ${redo ? 'redo' : 'undo'}`);
  }
  if (ask.page) return ask.page(redo ? 'redo' : 'undo');
  return failed({ kind: 'part-not-in-yet', what: `${redo ? 'redoing' : 'undoing'} without an active visit` });
}

export async function universesVerbAsked(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  if (ask.saving?.universes) return ask.saving.universes(ask.args);
  if (ask.page) return ask.page('universes');
  return failed({ kind: 'part-not-in-yet', what: 'saved universes list without the title screen' });
}
